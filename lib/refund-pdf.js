import {PDFDocument,PageSizes,StandardFonts,rgb} from 'pdf-lib';
import {PNG} from 'pngjs';
import {TZ} from './config.js';
import {fail} from './security.js';

const [height,width]=PageSizes.A4;
const ink=rgb(0,0,0);
const currency=new Intl.NumberFormat('id-ID');
const dateFormat=new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:TZ});

function wrap(text,font,size,maxWidth){
  const supported=new Set(font.getCharacterSet());
  const clean=Array.from(String(text).replace(/\s+/g,' '),char=>supported.has(char.codePointAt(0))?char:'?').join('');
  const lines=[];
  let line='';
  const measure=value=>font.widthOfTextAtSize(value,size);
  for(let word of clean.split(' ')){
    if(line&&measure(line+' '+word)>maxWidth){lines.push(line);line='';}
    while(word&&measure(word)>maxWidth){
      let end=1;
      while(measure(word.slice(0,end+1))<=maxWidth)end++;
      lines.push(word.slice(0,end));
      word=word.slice(end);
    }
    if(word)line+=(line?' ':'')+word;
  }
  if(line)lines.push(line);
  return lines;
}

function drawText(page,text,font,{x,top,width:boxWidth,height:boxHeight,size=9,center=false}){
  let lines=wrap(text,font,size,boxWidth);
  while(size>4&&lines.length*size*1.2>boxHeight){
    size-=0.5;
    lines=wrap(text,font,size,boxWidth);
  }
  if(lines.length*size*1.2>boxHeight)throw fail('Isian terlalu panjang untuk kolom form refund.');
  lines.forEach((line,index)=>page.drawText(line,{font,size,x:center?x+(boxWidth-font.widthOfTextAtSize(line,size))/2:x,
    y:height-top-size-index*size*1.2,color:ink}));
}

function compactSignature(data){
  let image;
  try{image=PNG.sync.read(data);}
  catch{throw fail('Gambar tanda tangan tidak dapat dibaca. Unggah ulang sebagai PNG.');}
  let left=image.width,right=-1,top=image.height,bottom=-1;
  for(let y=0;y<image.height;y++){
    for(let x=0;x<image.width;x++){
      const i=(y*image.width+x)*4;
      if(image.data[i+3]<16||Math.min(image.data[i],image.data[i+1],image.data[i+2])>245)continue;
      left=Math.min(left,x);
      right=Math.max(right,x);
      top=Math.min(top,y);
      bottom=Math.max(bottom,y);
    }
  }
  if(right<left)throw fail('Gambar tanda tangan kosong.');
  const cropped=new PNG({width:right-left+1,height:bottom-top+1});
  PNG.bitblt(image,cropped,left,top,cropped.width,cropped.height,0,0);
  return PNG.sync.write(cropped);
}

function centeredImage(page,image,x,top,boxWidth,boxHeight){
  const {width,height:imageHeight}=image.scaleToFit(boxWidth,boxHeight);
  page.drawImage(image,{x:x+(boxWidth-width)/2,y:height-top-(boxHeight+imageHeight)/2,width,height:imageHeight});
}

export async function refundPdf(fields,now,proof,signature){
  const pdf=await PDFDocument.create();
  pdf.setTitle('Form Refund PrimaKu');
  const [regular,bold,italic]=await Promise.all([StandardFonts.Helvetica,StandardFonts.HelveticaBold,StandardFonts.HelveticaBoldOblique]
    .map(font=>pdf.embedFont(font)));
  const page=pdf.addPage([width,height]);
  const left=28,right=width-28,tableWidth=right-left;
  const box=(x,top,w,h)=>page.drawRectangle({x,y:height-top-h,width:w,height:h,borderColor:ink,borderWidth:0.7});
  const text=(value,x,top,w,h,font=regular,center=false,size=9)=>drawText(page,value,font,{x:x+5,top,width:w-10,height:h,size,center});
  const amount='Rp '+currency.format(Number(fields.amount));
  const top=21;
  box(left,top,143,35);
  box(left+143,top,tableWidth-253,35);
  box(right-110,top,110,35);
  text('Dokumen internal',left,top+11,143,20,italic,true);
  text('PT. PRIMA BINA FARMA',left+143,top+5,tableWidth-253,13,bold,true);
  text('PERMINTAAN REFUND BOOKING VACCINE',left+143,top+18,tableWidth-253,13,bold,true);
  text('No:',right-110,top+4,110,13,regular,true);
  text(fields.reference||'………………………',right-110,top+17,110,17,regular,true);
  const split=tableWidth*0.61;
  box(left,56,split,36);
  box(left+split,56,tableWidth-split,36);
  text('Untuk Kegiatan:',left,60,split,13);
  text('Refund '+(fields.clinic||fields.name),left,72,split,18,bold);
  text('Tanggal : '+dateFormat.format(now),left+split,60,tableWidth-split,13);
  text('Lampiran : '+(proof?1:0),left+split,73,tableWidth-split,13);
  page.drawRectangle({x:left,y:height-109,width:tableWidth,height:17,color:ink});

  const widths=[24,118,97,93,130,135,51,70,tableWidth-718];
  const headers=['No','Nama','No. NIK','NPWP','Email','No. Rekening','Bank','A/N','Nominal (Rp.)'];
  const values=['1.',fields.name,fields.nik||'-',fields.npwp||'-',fields.email,fields.account,fields.bank,fields.holder,amount];
  let x=left;
  widths.forEach((w,index)=>{
    box(x,109,w,29);
    text(headers[index],x,117,w,20,italic,true);
    box(x,138,w,64);
    text(values[index],x,144,w,55);
    for(let row=0;row<7;row++)box(x,202+row*16,w,16);
    x+=w;
  });
  text('Pajak',right-widths[8]-widths[7],271,widths[7],13);
  text('-',right-widths[8],271,widths[8],13);
  text('Total',right-widths[8]-widths[7],287,widths[7],13);
  text(amount,right-widths[8],287,widths[8],13);

  x=left;
  const approvalTop=314,bodyTop=333,bodyHeight=106,nameHeight=24;
  const approvals=['Pembukuan','Disetujui','Mengetahui','','Diajukan','penerima'];
  const approvalWidths=[117,164,155,144,108,tableWidth-688];
  for(const [index,w] of approvalWidths.entries()){
    box(x,approvalTop,w,19);
    text(approvals[index],x,approvalTop+5,w,13,bold,true);
    box(x,bodyTop,w,bodyHeight);
    if(index===1){
      text('VP of Business Development',x,bodyTop+6,w,18,bold);
      text('Indirawati P. Nugraha',x,bodyTop+bodyHeight-15,w,13,bold);
    }
    if(index===4){
      if(signature){
        const image=await pdf.embedPng(compactSignature(signature.data));
        centeredImage(page,image,x+13,bodyTop+9,w-26,bodyHeight-nameHeight-18);
      }
      text(fields.submitterName||'Andrian Wicaksono',x,bodyTop+bodyHeight-nameHeight+4,w,nameHeight-6,bold,true);
    }
    x+=w;
  }

  const evidence=pdf.addPage([width,height]);
  const reasonLines=wrap('Alasan Cancel: '+fields.reason,regular,10,tableWidth);
  const reasonHeight=Math.max(20,reasonLines.length*12);
  drawText(evidence,reasonLines.join(' '),regular,{x:left,top:32,width:tableWidth,height:reasonHeight+2,size:10});
  if(proof?.mime==='application/pdf'){
    try{
      const original=await PDFDocument.load(proof.data);
      for(const copy of await pdf.copyPages(original,original.getPageIndices()))pdf.addPage(copy);
    }catch{throw fail('PDF bukti pembayaran tidak dapat dibaca. Unggah ulang PDF yang bisa dibuka.');}
  }else if(proof){
    let image;
    try{image=await (proof.mime==='image/png'?pdf.embedPng(proof.data):pdf.embedJpg(proof.data));}
    catch{throw fail('Gambar bukti pembayaran tidak dapat dibaca. Unggah ulang sebagai PNG atau JPG.');}
    const imageTop=48+reasonHeight;
    centeredImage(evidence,image,left,imageTop,tableWidth,height-imageTop-32);
  }
  return Buffer.from(await pdf.save());
}
