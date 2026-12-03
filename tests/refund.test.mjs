import test from 'node:test';
import assert from 'node:assert/strict';
import {refundDocument,refundFields,refundMessage} from '../lib/refund.js';

const entry={name:'Nama & Contoh',email:'customer@example.com',account:'001234',bank:'Bank Contoh',
  holder:'Pemilik Rekening',reason:'Pesanan dibatalkan',amount:'125000',to:'staff@example.com',
  subject:'Refund pelanggan',message:'Detail refund\n\nSignature CS'};

function documentXml(buffer){
  for(let i=0;buffer.readUInt32LE(i)===0x04034b50;){
    const size=buffer.readUInt32LE(i+18),nameLength=buffer.readUInt16LE(i+26);
    const start=i+30+nameLength;
    if(buffer.subarray(i+30,start).toString()==='word/document.xml')return buffer.subarray(start,start+size).toString();
    i=start+size;
  }
  throw new Error('Word document XML missing');
}

test('refund copies the form layout, escapes values, and preserves leading zeros',()=>{
  const date=new Date('2026-12-03T12:00:00Z');
  const xml=documentXml(refundDocument(refundFields(entry),true,date));
  assert.match(xml,/<w:tbl>/);
  assert.match(xml,/Nama &amp; Contoh/);
  assert.match(xml,/001234/);
  assert.match(xml,/Rp 125\.000/);
  assert.match(xml,/3 Desember 2026/);
  assert.match(xml,/Lampiran : 1/);
  assert.doesNotMatch(xml,/\{\{\w+\}\}/);
});

test('refund email includes the filled Word form and user signature and rejects unsafe headers',()=>{
  const mime=Buffer.from(refundMessage(entry),'base64url').toString();
  assert.match(mime,/To: staff@example\.com/);
  assert.match(mime,/filename="Form Refund PrimaKu\.docx"/);
  assert.ok(mime.includes(Buffer.from(entry.message).toString('base64')));
  assert.throws(()=>refundMessage({...entry,to:'staff@example.com\nBcc: other@example.com'}),/baris baru|karakter/);
  assert.throws(()=>refundMessage({...entry,proof:{type:'image/png',data:Buffer.from('different type').toString('base64')}}),/tidak valid/);
});
