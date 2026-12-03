import test from 'node:test';
import assert from 'node:assert/strict';
import {noteRequests,readDocNotes} from '../lib/notes-doc.js';

const now=new Date('2026-12-03T10:21:00Z');
function documentFor(entries){
  let index=1;
  return {body:{content:entries.map(([namedStyleType,text])=>{
    const startIndex=index;
    index+=text.length+1;
    return {startIndex,endIndex:index,paragraph:{
      paragraphStyle:{namedStyleType},elements:[{textRun:{content:text+'\n'}}]
    }};
  })}};
}

test('personal notes creates headings in WIB and reuses the existing day section',()=>{
  const requests=noteRequests(documentFor([['NORMAL_TEXT','']]),'Topik','Isi',now);
  assert.deepEqual(requests[0],{insertText:{location:{index:1},text:'Desember 2026\n3 Desember 2026\n17:21 WIB · Topik\nIsi\n'}});
  assert.deepEqual(requests.slice(1).map(request=>request.updateParagraphStyle.paragraphStyle.namedStyleType),
    ['HEADING_1','HEADING_2','HEADING_3','NORMAL_TEXT']);
  const doc=documentFor([
    ['HEADING_1','Desember 2026'],['HEADING_2','3 Desember 2026'],
    ['HEADING_3','16:00 WIB · Catatan awal'],['NORMAL_TEXT','Isi awal'],
    ['HEADING_2','4 Desember 2026'],['HEADING_3','08:11 WIB · Hari berikutnya'],['NORMAL_TEXT','Isi lain']
  ]);
  const append=noteRequests(doc,'Topik','Isi',now);
  assert.equal(append[0].insertText.location.index,doc.body.content[4].startIndex);
  assert.equal(append[0].insertText.text,'17:21 WIB · Topik\nIsi\n');
  assert.deepEqual(readDocNotes(doc),[
    ['2026-12-04T08:11:00+07:00','Hari berikutnya','Isi lain'],
    ['2026-12-03T16:00:00+07:00','Catatan awal','Isi awal']
  ]);
});

test('a new month adds one month and date heading after the existing notes',()=>{
  const doc=documentFor([
    ['HEADING_1','November 2026'],['HEADING_2','30 November 2026'],
    ['HEADING_3','08:00 WIB · Lama'],['NORMAL_TEXT','Isi lama']
  ]);
  const [request]=noteRequests(doc,'Baru','Isi baru',now);
  assert.equal(request.insertText.location.index,doc.body.content.at(-1).endIndex-1);
  assert.match(request.insertText.text,/^\nDesember 2026\n3 Desember 2026\n/);
});
