import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

const source=readFileSync(new URL('../dist/common.js',import.meta.url),'utf8');
function harness(){
 const sandbox={window:{SV_SEED:{schema:11}},structuredClone,crypto:webcrypto,Date,document:{querySelector(){return null;}}};
 vm.createContext(sandbox);vm.runInContext(source+'\nglobalThis.actual={mutateMobileState,initialMobileState};',sandbox);return sandbox.actual;
}
test('explicit local clear removes private remnants and personal songs without creating a blocking clear audit',()=>{
 const {mutateMobileState}=harness(),state={schema:11,revision:8,sessions:[{id:'old'}],posts:[{id:'private-note'}],reports:[{id:'private-feedback'}],binding:{serial:'local'},orders:[{id:'old-order'}],presets:[{id:'old-preset'}],projects:[{id:'old-project'}],codes:[{id:'old-code'}],audit:[{action:'old-operation'}],userPractice:{dailyGoal:30,completedLessons:['old']},songs:[{id:'stock',category:'beginner'},{id:'mine',category:'custom'}]};
 const cleared=mutateMobileState(structuredClone(state),{type:'clear-user'});
 for(const key of ['sessions','posts','reports','orders','presets','projects','codes','audit'])assert.equal(cleared[key].length,0,key+' must not block an empty-library restore');
 assert.equal(cleared.binding,null);assert.equal(cleared.songs.length,1);assert.equal(cleared.songs[0].id,'stock');assert.equal(cleared.revision,9);assert.equal(cleared.userPractice.dailyGoal,20);
 assert.equal(state.audit.length,1);assert.equal(state.songs.length,2,'the original snapshot remains intact until commit');
});
test('ordinary user changes still retain a local audit entry',()=>{
 const {mutateMobileState}=harness(),state={revision:1,audit:[],userPractice:{dailyGoal:20,completedLessons:[]}};
 const next=mutateMobileState(structuredClone(state),{type:'practice-settings',dailyGoal:25});assert.equal(next.audit.length,1);assert.equal(next.audit[0].action,'practice-settings');assert.equal(state.audit.length,0);
});
