import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const file=new URL('../workflow/teams-adaptive-card.json',import.meta.url);
const source=fs.readFileSync(file,'utf8');
const card=JSON.parse(source);
const textBlocks=[];
const walk=value=>{if(Array.isArray(value))return value.forEach(walk);if(!value||typeof value!=='object')return;if(value.type==='TextBlock')textBlocks.push(value);Object.values(value).forEach(walk)};
walk(card);
test('Teams Adaptive Card uses the Mission Insights amber warning accent for branded headings',()=>{
  const branded=['MISSION INSIGHTS','WATCH CENTER','INCIDENT DECISION NOTIFICATION','OPERATIONAL CONTEXT','INCIDENT DESCRIPTION','WATCH OFFICER ASSESSMENT','MISSION INSIGHTS · OPERATIONAL WORKFLOW RECORD'];
  for(const text of branded)assert.equal(textBlocks.find(block=>block.text===text)?.color,'Warning',text);
  assert.doesNotMatch(source,/"color"\s*:\s*"Accent"/);
});
test('Teams card preserves semantic priority and decision colors',()=>{
  assert.match(source,/'Attention'/);
  assert.match(source,/'Good'/);
  assert.match(source,/triggerBody\(\)\?\['priority'\]/);
  assert.match(source,/triggerBody\(\)\?\['decision'\]/);
});

test('Teams card provides adjacent links to Mission Insights and the incident source',()=>{
  assert.deepEqual(card.actions.map(action=>action.title),['Open in Mission Insights','Open Incident Source']);
  assert.equal(card.actions[0].type,'Action.OpenUrl');
  assert.equal(card.actions[1].type,'Action.OpenUrl');
  assert.match(card.actions[0].url,/missionInsightsUrl/);
  assert.match(card.actions[1].url,/incidentSourceUrl/);
});

test('Teams card includes an applicable SOP link only when a URL is supplied',()=>{
  const sopLink=textBlocks.find(block=>String(block.text).includes('[Open applicable SOP]'));
  assert.ok(sopLink);
  assert.match(sopLink.text,/empty\(coalesce\(triggerBody\(\)\?\['sopUrl'\]/);
  assert.match(sopLink.text,/triggerBody\(\)\?\['completionNotes'\]/);
  assert.match(sopLink.text,/concat\('\[Open applicable SOP\]\('/);
});
