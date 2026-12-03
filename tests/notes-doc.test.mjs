import test from 'node:test';
import assert from 'node:assert/strict';
import {editNoteRequests,noteRequests,readDocNotes} from '../lib/notes-doc.js';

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


test('editing updates only the chosen note, including when two notes share a timestamp and title',()=>{
  const doc=documentFor([
    ['HEADING_1','Desember 2026'],['HEADING_2','3 Desember 2026'],
    ['HEADING_3','16:00 WIB · Topik'],['NORMAL_TEXT','Catatan lain'],
    ['HEADING_3','16:00 WIB · Topik'],['NORMAL_TEXT','Isi lama 😀'],
    ['NORMAL_TEXT','Baris kedua'],['NORMAL_TEXT',''],
    ['HEADING_2','4 Desember 2026'],['HEADING_3','08:00 WIB · Besok'],['NORMAL_TEXT','Isi besok']
  ]);
  const entries=doc.body.content;
  const start=entries[4].startIndex;
  const requests=editNoteRequests(doc,start,'Judul baru','Isi baru\nBaris baru');
  let text=' '+entries.map(row=>row.paragraph.elements[0].textRun.content).join('');
  for(const request of requests){
    if(request.deleteContentRange){
      const {startIndex,endIndex}=request.deleteContentRange.range;
      text=text.slice(0,startIndex)+text.slice(endIndex);
    }else{
      const {location,text:insert}=request.insertText;
      text=text.slice(0,location.index)+insert+text.slice(location.index);
    }
  }
  assert.match(text,/16:00 WIB · Topik\nCatatan lain\n16:00 WIB · Judul baru\nIsi baru\nBaris baru\n\n4 Desember 2026/);
  assert.match(text,/08:00 WIB · Besok\nIsi besok\n$/);
  assert.throws(()=>editNoteRequests(doc,entries[1].startIndex,'Salah','Salah'),/Catatan sudah berubah/);
});


test('notes round-trip emphasis with UTF-16 offsets after emoji',()=>{
  const doc=documentFor([
    ['HEADING_1','Desember 2026'],['HEADING_2','3 Desember 2026'],
    ['HEADING_3','16:00 WIB · Topik'],['NORMAL_TEXT','😀 Selesai']
  ]);
  const [heading,body]=doc.body.content.slice(-2);
  body.paragraph.elements=[
    {textRun:{content:'😀 '}},
    {textRun:{content:'Selesai\n',textStyle:{bold:true,strikethrough:true}}}
  ];
  const spans=[{start:3,end:10,marks:['bold','strikethrough']}];
  assert.deepEqual(readDocNotes(doc,true)[0].slice(2),['😀 Selesai',heading.startIndex,spans]);
  const [clear]=editNoteRequests(doc,heading.startIndex,'Topik','😀 Selesai',[]);
  assert.deepEqual(clear.updateTextStyle.textStyle,{bold:false,italic:false,underline:false,strikethrough:false});
  const docRequests=noteRequests(doc,'Baru','😀 Selesai',now,spans);
  const start=docRequests[0].insertText.location.index+docRequests[0].insertText.text.indexOf('😀');
  assert.deepEqual(docRequests.at(-1).updateTextStyle,{
    range:{startIndex:start+3,endIndex:start+10},textStyle:{bold:true,strikethrough:true},fields:'bold,strikethrough'
  });
});
