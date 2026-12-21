"""Run from project root with an authenticated Wrangler. Never prints database values."""
import datetime, hashlib, json, os, pathlib, sqlite3, subprocess, sys, tempfile, tomllib, urllib.parse
Path = pathlib.Path
def check(cond, msg):
    if not cond:
        raise ValueError(msg)
def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()
def verify(path, tables):
    # Restore the local trusted Wrangler SQL export only. Never run SQL against a remote database.
    with tempfile.TemporaryDirectory(dir=path.parent) as d:
        db = sqlite3.connect(Path(d)/'restore.sqlite')
        try:
            db.set_authorizer(lambda action,*args: sqlite3.SQLITE_DENY if action in
                (sqlite3.SQLITE_ATTACH,sqlite3.SQLITE_DETACH) else sqlite3.SQLITE_OK)
            db.executescript(path.read_text())
            check(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'restore integrity')
            check(not db.execute('PRAGMA foreign_key_check').fetchone(),'foreign keys')
            for k,n in tables.items():
                check(db.execute('SELECT COUNT(*) FROM "' + k.replace('"','""')+'"').fetchone()[0]==n,'row count')
            check(tables['ledger_documents']>0,'empty ledger')
            for k,v in db.execute("SELECT key,value FROM ledger_documents WHERE value LIKE '{\"ledgerChunks\":%'"):
                prefix='~94/'+urllib.parse.quote(k,safe="~()*!.'-_")+'/'
                parts=list(db.execute("SELECT key,value FROM ledger_documents WHERE key>=? AND key<? AND key<>? ORDER BY key",(prefix,prefix+'~',prefix+'rev')))
                check([row[0] for row in parts]==[prefix+str(i).zfill(7) for i in range(json.loads(v)['ledgerChunks'])],'chunk gap')
                json.loads(''.join(row[1] for row in parts))
        finally:
            db.close()
def main():
    os.umask(0o077)
    config=tomllib.loads(Path('wrangler.toml').read_text())
    target=next(x for x in config['d1_databases'] if x['binding']=='DB')
    root=Path(sys.argv[1]).expanduser().resolve()
    check(Path.cwd().resolve().parent not in [root,*root.parents], 'use private storage outside the project')
    root.mkdir(mode=0o700,parents=True,exist_ok=False)
    dump=root/'database.sql'
    def remote(cmd,*args):
        return subprocess.run(['wrangler','d1',cmd,'DB','--remote',*args],check=True,capture_output=True,text=True).stdout
    def query(sql):
        return json.loads(remote('execute','--command',sql,'--json'))[0]['results']
    names=[r['name'] for r in query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY name")]
    check({'ledger_documents','ledger_users','ledger_sessions'}.issubset(names),'missing tables')
    def counts():
        q=' UNION ALL '.join("SELECT "+str(i)+" AS i,count(*) AS n FROM \""+n.replace('"','""')+"\"" for i,n in enumerate(names))
        return {names[int(r['i'])]:int(r['n']) for r in query(q)}
    before=counts()
    remote('export','--output',str(dump))
    check(before==counts(),'counts changed during export')
    verify(dump,before)
    audit=dict(verifiedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),databaseId=target['database_id'],counts=before,sha256=sha(dump))
    with (root/'verified.json').open('x') as f:
        json.dump(audit,f)
    print('Verified local restore and counts',len(before),'tables',before['ledger_documents'],'ledger rows',audit['sha256'])
if __name__=='__main__':
    try:main()
    except Exception as error:
        sys.exit('Backup unverified. Halt deployment. Failure class '+type(error).__name__)
