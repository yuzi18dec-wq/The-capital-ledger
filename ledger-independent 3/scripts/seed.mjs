import {spawnSync} from 'node:child_process';
if(!process.argv.includes('--empty-database-confirmed'))throw Error('Only seed an empty database. Pass --empty-database-confirmed.');
const r=spawnSync('npx',['wrangler','d1','execute','capital-ledger-free','--remote','--file=seed/import.sql'],{stdio:'inherit'});process.exit(r.status??1);
