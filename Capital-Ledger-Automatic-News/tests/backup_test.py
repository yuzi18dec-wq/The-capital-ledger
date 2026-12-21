from pathlib import Path
import json,sqlite3,sys,tempfile,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from ops.backup import verify
class BackupCheck(unittest.TestCase):
 def test_restored_fixture(self):
  with tempfile.TemporaryDirectory() as tmp:
   dump=Path(tmp)/'test.sql'
   db=sqlite3.connect(':memory:')
   db.execute('CREATE TABLE ledger_documents(key TEXT PRIMARY KEY,value TEXT NOT NULL)')
   db.executemany('INSERT INTO ledger_documents VALUES (?,?)',[('large.json',json.dumps(dict(ledgerChunks=2),separators=(',',':'))),('~94/large.json/0000000','['),('~94/large.json/0000001',']')])
   dump.write_text('\n'.join(db.iterdump()))
   verify(dump,dict(ledger_documents=3))
   with self.assertRaises(ValueError):verify(dump,dict(ledger_documents=4))
   db.execute("DELETE FROM ledger_documents WHERE key LIKE '%0000000'")
   dump.write_text('\n'.join(db.iterdump()))
   with self.assertRaises(ValueError):verify(dump,dict(ledger_documents=2))
   db.close()
if __name__=='__main__':unittest.main()
