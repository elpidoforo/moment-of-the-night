const test = require("node:test");
const assert = require("node:assert/strict");
const {makeBrief,normalize} = require("../app/model.js");
const event={lead:"Iris",second:"Theo",origin:"Cinema queue",detail:"One ticket",ending:"Doors open"};
test("wedding timeline is continuous and finishes on the entrance cue",()=>{
 const brief=makeBrief(event);
 assert.equal(brief.durationSeconds,75);
 assert.deepEqual(brief.scenes.map(s=>[s.startSecond,s.endSecond]),[[0,20],[20,55],[55,75]]);
 assert.deepEqual(brief.cast,["Iris","Theo"]);assert.equal(brief.indicativePrice.amount,199);
});
test("party keeps a single lead and creates a Greek cue",()=>{
 const brief=makeBrief({...event,format:"party",language:"el"});
 assert.deepEqual(brief.cast,["Iris"]);assert.equal(brief.indicativePrice.amount,79);
 assert.equal(brief.scenes.at(-1).endSecond,60);assert.match(brief.venueCue,/πρόποση/);
});
test("incomplete input cannot become a brief",()=>{
 for(const bad of [{lead:"  "},{detail:""},{second:""}]) assert.throws(()=>makeBrief({...event,...bad}));
});
test("saved drafts allow only intake fields and exclude media",()=>{
 const data=normalize({...event,other:"ignored",photo:"base64",venue:"  Larnaka  "});
 assert.equal(data.venue,"Larnaka");assert.equal(data.other,undefined);assert.equal(data.photo,undefined);
 assert.ok(!("secondPersonPhoto" in makeBrief(event)));
});
