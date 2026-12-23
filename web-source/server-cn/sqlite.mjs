/* SQLite storage for the mainland China server: a D1-compatible wrapper over node:sqlite,
   so the shared community API (worker/community.mjs) runs unchanged. */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export function openDatabase(file){
  const sqlite=new DatabaseSync(file,{timeout:5000});
  sqlite.exec('PRAGMA foreign_keys=ON');
  if(file!==':memory:'){sqlite.exec('PRAGMA journal_mode=WAL');sqlite.exec('PRAGMA synchronous=NORMAL');}
  const cache=new Map();
  function statement(sql){let s=cache.get(sql);if(!s){s=sqlite.prepare(sql);if(cache.size>500)cache.clear();cache.set(sql,s);}return s;}
  const changes=sqlite.prepare('SELECT changes() AS n'),lastId=sqlite.prepare('SELECT last_insert_rowid() AS n');
  function prepared(sql,values=[]){
    function execute(){
      const results=statement(sql).all(...values);
      const write=!/^\s*(?:SELECT|PRAGMA|EXPLAIN)\b/i.test(sql);
      return {success:true,results:results.map(row=>({...row})),meta:{changes:write?Number(changes.get().n):0,last_row_id:Number(lastId.get().n)}};
    }
    return {
      sql,values,execute,
      bind(...input){return prepared(sql,input.map(value=>typeof value==='boolean'?Number(value):value===undefined?null:value));},
      async all(){return execute();},
      async first(column){const row=execute().results[0]||null;return column===undefined?row:row?.[column]??null;},
      async run(){return execute();},
      async raw(){return execute().results.map(row=>Object.values(row));},
    };
  }
  return {
    sqlite,
    prepare:prepared,
    async batch(statements){
      sqlite.exec('BEGIN IMMEDIATE');
      try{const results=statements.map(s=>s.execute());sqlite.exec('COMMIT');return results;}
      catch(error){sqlite.exec('ROLLBACK');throw error;}
    },
    // Synchronous helpers for the server's own tables.
    get(sql,...values){const row=statement(sql).get(...values);return row?{...row}:null;},
    all(sql,...values){return statement(sql).all(...values).map(row=>({...row}));},
    run(sql,...values){return statement(sql).run(...values);},
    transaction(fn){sqlite.exec('BEGIN IMMEDIATE');try{const value=fn();sqlite.exec('COMMIT');return value;}catch(error){sqlite.exec('ROLLBACK');throw error;}},
    close(){cache.clear();sqlite.close();},
  };
}

function apply(db,tag,sql){
  const hash=createHash('sha256').update(sql).digest('hex');
  const existing=db.get('SELECT hash FROM __sv_migrations WHERE tag=?',tag);
  if(existing){if(existing.hash!==hash)throw Error('Applied migration changed: '+tag);return false;}
  db.transaction(()=>{db.sqlite.exec(sql);db.run('INSERT INTO __sv_migrations (tag,hash,applied_at) VALUES (?,?,?)',tag,hash,new Date().toISOString());});
  return true;
}

// Applies the shared Drizzle migrations, then the server's own migrations, each once.
export function migrate(db,{drizzleDir,ownDir}){
  db.sqlite.exec('CREATE TABLE IF NOT EXISTS __sv_migrations (tag TEXT PRIMARY KEY, hash TEXT NOT NULL, applied_at TEXT NOT NULL)');
  const applied=[];
  const journal=JSON.parse(readFileSync(join(drizzleDir,'meta','_journal.json'),'utf8'));
  if(!Array.isArray(journal.entries))throw Error('Drizzle migration journal is invalid');
  let last=-1;
  for(const entry of journal.entries){
    if(!Number.isInteger(entry.idx)||entry.idx<=last||!/^[A-Za-z0-9_-]+$/.test(entry.tag||''))throw Error('Drizzle migration order is invalid');
    last=entry.idx;
    if(apply(db,'drizzle/'+entry.tag,readFileSync(join(drizzleDir,entry.tag+'.sql'),'utf8')))applied.push('drizzle/'+entry.tag);
  }
  for(const name of readdirSync(ownDir).filter(n=>/^\d{4}_[a-z0-9_]+\.sql$/.test(n)).sort()){
    if(apply(db,'cn/'+name,readFileSync(join(ownDir,name),'utf8')))applied.push('cn/'+name);
  }
  return applied;
}
