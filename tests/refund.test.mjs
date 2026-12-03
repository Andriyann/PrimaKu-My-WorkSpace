import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument,decodePDFRawStream} from 'pdf-lib';
import {PNG} from 'pngjs';
import {deliverRefund,finishRefundGmail,refundDownload,refundFields,refundMessage,startRefundGmail} from '../lib/refund.js';
import {refundPdf} from '../lib/refund-pdf.js';

const entry={name:'Nama & Contoh',clinic:'Klinik Contoh',bookingCode:'BVP-001',email:'customer@example.com',account:'001234',bank:'Bank Contoh',
  holder:'Pemilik Rekening',reason:'Pesanan dibatalkan',amount:'125000',to:'staff@example.com',
  subject:'Refund pelanggan',message:'Klinik Contoh\nKode Booking: BVP-001\nDetail refund\n\nSignature CS'};

function pageCommands(page){
  return page.node.Contents().asArray().map(item=>
    Buffer.from(decodePDFRawStream(page.doc.context.lookup(item)).decode()).toString()).join('\n');
}

function pageText(page){
  return [...pageCommands(page).matchAll(/<([0-9A-F]+)> Tj/g)].map(([,hex])=>Buffer.from(hex,'hex').toString('latin1')).join(' ');
}

test('refund PDF keeps form details, centers signature ink and embeds payment proof',async()=>{
  const image=new PNG({width:20,height:20});
  for(let y=2;y<6;y++)for(let x=1;x<3;x++)image.data[(y*20+x)*4+3]=255;
  const png={mime:'image/png',data:PNG.sync.write(image)};
  const bytes=await refundPdf(refundFields(entry),new Date('2026-12-03T12:00:00Z'),png,png);
  const pdf=await PDFDocument.load(bytes);
  const [form,evidence]=pdf.getPages();
  assert.equal(pdf.getPageCount(),2);
  const text=pageText(form);
  for(const value of ['Nama & Contoh','001234','Rp 125.000','Refund Klinik Contoh','Indirawati P. Nugraha',
    'VP of Business Development','PERMINTAAN REFUND BOOKING VACCINE','3 Desember 2026','Lampiran : 1'])assert.ok(text.includes(value),value);
  assert.match(pageText(evidence),/Alasan Cancel: Pesanan dibatalkan/);
  assert.doesNotMatch(pageText(evidence),/Kode Booking|BVP-001/);
  const placement=/1 0 0 1 ([\d.]+) ([\d.]+) cm\s+1 0 0 1 0 0 cm\s+([\d.]+) 0 0 ([\d.]+) 0 0 cm(?:\s+1 0 0 1 0 0 cm)?\s+\/Image-[\d]+ Do/;
  const [,x,y,w,h]=pageCommands(form).match(placement).map(Number);
  assert.equal(w/h,0.5);
  assert.equal(x+w/2,662);
  assert.ok(Math.abs(y+h/2-(form.getHeight()-374))<0.001);
  const [,photoX,,photoWidth]=pageCommands(evidence).match(placement).map(Number);
  assert.ok(Math.abs(photoX+photoWidth/2-evidence.getWidth()/2)<0.001);
});

test('refund download appends pages from a PDF proof',async()=>{
  const proof=await PDFDocument.create();
  proof.addPage();
  const file=await refundDownload({...entry,proof:{type:'application/pdf',data:Buffer.from(await proof.save()).toString('base64')}});
  assert.equal(file.mime,'application/pdf');
  assert.equal(file.name,'Form Refund PrimaKu.pdf');
  assert.equal((await PDFDocument.load(Buffer.from(file.data,'base64'))).getPageCount(),3);
});

test('refund email attaches the PDF form and rejects unsafe headers',async()=>{
  const mime=Buffer.from(await refundMessage({...entry,cc:'indira@example.com,fin@example.com',amount:'Rp 125.000'}),'base64url').toString();
  assert.match(mime,/To: staff@example\.com/);
  const html=/<strong>Klinik Contoh<\/strong>/;
  const htmlPart=mime.split('Content-Type: text/html; charset=UTF-8')[1].split('\r\n\r\n')[1].split('\r\n--')[0];
  assert.match(Buffer.from(htmlPart,'base64').toString(),html);
  assert.match(mime,/Cc: indira@example\.com,\r\n fin@example\.com/);
  assert.match(mime,/filename="Form Refund PrimaKu\.pdf"/);
  const textPart=mime.split('Content-Type: text/plain; charset=UTF-8')[1].split('\r\n\r\n')[1].split('\r\n--')[0];
  assert.equal(Buffer.from(textPart,'base64').toString(),entry.message);
  await assert.rejects(()=>refundMessage({...entry,to:'staff@example.com\nBcc: other@example.com'}),/baris baru|karakter/);
  await assert.rejects(()=>refundMessage({...entry,proof:{type:'image/png',data:Buffer.from('different type').toString('base64')}}),/tidak valid/);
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
