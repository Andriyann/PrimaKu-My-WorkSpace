import test from 'node:test';
import assert from 'node:assert/strict';
import {deliverRefund,finishRefundGmail,refundDocument,refundFields,refundMessage,startRefundGmail} from '../lib/refund.js';

const entry={name:'Nama & Contoh',clinic:'Klinik Contoh',bookingCode:'BVP-001',email:'customer@example.com',account:'001234',bank:'Bank Contoh',
  holder:'Pemilik Rekening',reason:'Pesanan dibatalkan',amount:'125000',to:'staff@example.com',
  subject:'Refund pelanggan',message:'Klinik Contoh\nKode Booking: BVP-001\nDetail refund\n\nSignature CS'};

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
  assert.match(xml,/Alasan Cancel: Pesanan dibatalkan/);
  assert.doesNotMatch(xml,/Kode Booking|BVP-001/);
  assert.match(xml,/Refund Klinik Contoh/);
  assert.match(xml,/VP of Business Development<\/w:t>(?:(?!<\/w:tc>).)*Indirawati P\. Nugraha/s);
  assert.match(xml,/PERMINTAAN REFUND BOOKING VACCINE/);
  assert.match(xml,/3 Desember 2026/);
  assert.match(xml,/Lampiran : 1/);
  assert.doesNotMatch(xml,/\{\{\w+\}\}/);
});

test('refund centers proof and signature in separate Word paragraphs',()=>{
  const png={mime:'image/png',data:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFf4AAAAASUVORK5CYII=','base64')};
  const xml=documentXml(refundDocument(refundFields(entry),true,new Date(),png,png));
  const paragraphs=xml.match(/<w:p(?=[ >])[^>]*>.*?<\/w:p>/gs);
  assert.match(paragraphs.find(p=>p.includes('rIdRefund101')),/<w:jc w:val="center"\/>/);
  const evidence=paragraphs.find(p=>p.includes('rIdRefund102'));
  assert.match(evidence,/<w:jc w:val="center"\/>/);
  assert.doesNotMatch(evidence,/Alasan Cancel/);
});

test('refund email includes the filled Word form and user signature and rejects unsafe headers',()=>{
  const mime=Buffer.from(refundMessage({...entry,cc:'indira@example.com,fin@example.com',amount:'Rp 125.000'}),'base64url').toString();
  assert.match(mime,/To: staff@example\.com/);
  const html=/<strong>Klinik Contoh<\/strong>/;
  const htmlPart=mime.split('Content-Type: text/html; charset=UTF-8')[1].split('\r\n\r\n')[1].split('\r\n--')[0];
  assert.match(Buffer.from(htmlPart,'base64').toString(),html);
  assert.match(mime,/Cc: indira@example\.com,\r\n fin@example\.com/);
  assert.match(mime,/filename="Form Refund PrimaKu\.docx"/);
  const textPart=mime.split('Content-Type: text/plain; charset=UTF-8')[1].split('\r\n\r\n')[1].split('\r\n--')[0];
  assert.equal(Buffer.from(textPart,'base64').toString(),entry.message);
  assert.throws(()=>refundMessage({...entry,to:'staff@example.com\nBcc: other@example.com'}),/baris baru|karakter/);
  assert.throws(()=>refundMessage({...entry,proof:{type:'image/png',data:Buffer.from('different type').toString('base64')}}),/tidak valid/);
});

test('refund uses the Gmail send endpoint only on the send action',async t=>{
  const {ADMIN_EMAIL}=await import('../lib/config.js');
  const {sign}=await import('../lib/security.js');
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',SESSION_SECRET:'x'.repeat(32)});
  const res={setHeader(name,value){this[name]=value;}};
  const url=new URL(startRefundGmail(res));
  const admin='mw_admin='+sign({kind:'admin',email:ADMIN_EMAIL},600);
  const endpoints=[];
  t.mock.method(globalThis,'fetch',async (endpoint,options)=>{
    if(endpoint==='https://oauth2.googleapis.com/token'){
      assert.equal(options.body.get('grant_type'),'authorization_code');
      return Response.json({access_token:'private-token',expires_in:3600,scope:'openid email https://www.googleapis.com/auth/gmail.compose'});
    }
    if(endpoint==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    endpoints.push(endpoint);
    const payload=JSON.parse(options.body);
    assert.equal(options.headers.Authorization,'Bearer private-token');
    assert.ok(payload.raw||payload.message.raw);
    return Response.json({id:'mock'});
  });
  const req={headers:{cookie:admin+'; '+res['Set-Cookie'].split(';')[0]},
    query:{state:url.searchParams.get('state'),code:'code'}};
  assert.equal(await finishRefundGmail(req,res),'/?refund=connected');
  req.headers.cookie=admin+'; '+res['Set-Cookie'][1].split(';')[0];
  await deliverRefund(req,entry);
  assert.equal((await deliverRefund(req,entry,true)).url.split('#')[1],'sent');
  assert.deepEqual(endpoints,[
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
  ]);
});
