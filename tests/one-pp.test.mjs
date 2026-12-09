import test from 'node:test';
import assert from 'node:assert/strict';
import {onePPReview,saveOnePPClinic} from '../lib/one-pp.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('One PP review only appends a validated checked clinic and prevents repeat saves',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',TEAM_SHEET_ID:'team'});
  const metadata=[];
  const target=[[],[],['No','Clinic ID','Store Name','Giveaway','Join One Price','AE','No HP','Catatan','Sudah di inject?','Wilayah'],
    [1,'CLIN-1','Klinik Lama','No','Yes','','0811','Catatan awal','Sudah']];
  const source=[['Nama Faskes','Alamat','Domisili','No Telpon','AE','1PP'],
    ['KLINIK LAMA','Alamat 1','Bandung','0811','AE 1','TRUE'],
    ['Klinik Baru','Alamat 2','Bogor','0812','AE 2','TRUE'],
    ['Klinik Biasa','Alamat 3','Depok','0813','AE 3','FALSE']];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const path=decodeURIComponent(new URL(url).pathname);
    if(path.endsWith('/developerMetadata:search'))return Response.json({matchedDeveloperMetadata:metadata});
    if(path.endsWith('!A4:J4'))return Response.json({values:[target[3]]});
    if(path.endsWith(':batchUpdate')){
      const {requests}=JSON.parse(options.body);
      assert.equal(requests.length,2);
      const [update,association]=requests;
      assert.equal(update.updateCells.start.columnIndex,5);
      target[3][5]=update.updateCells.rows[0].values[0].userEnteredValue.stringValue;
      metadata.push(association.createDeveloperMetadata);
      return Response.json({});
    }
    if(path.includes('/team/values/'))return Response.json({values:source});
    if(path.endsWith(':append')){
      assert.match(path,/'Konfirmasi List One Price'!A3:J:append$/);
      assert.equal(new URL(url).searchParams.get('valueInputOption'),'RAW');
      const [row]=JSON.parse(options.body).values;
      if(row[2]==='Klinik Baru')assert.deepEqual(row,[2,'CLIN-2','Klinik Baru','No','Yes','AE Baru','0812','Sudah dicek','Belum','Bogor']);
      else assert.deepEqual(row,[3,'','Klinik Menunggu Akun','No','Yes','','0814','','Belum','']);
      target.push(row);
      return Response.json({updates:{updatedRange:'Konfirmasi List One Price!A5:H5'}});
    }
    if(path.includes('/values/'))return Response.json({values:target});
    return Response.json({sheets:[{properties:{title:'Konfirmasi List One Price',sheetId:1,gridProperties:{columnCount:10}}}]});
  });
  const {candidates}=await onePPReview();
  assert.deepEqual(candidates.map(clinic=>clinic.name),['Klinik Baru']);
  const {row,key}=candidates[0];
  const entry={row,key,code:'CLIN-2',ae:'AE Baru',phone:'0812',giveaway:'No',note:'Sudah dicek',join:'Yes',injection:'Belum',region:'Bogor'};
  await assert.rejects(saveOnePPClinic({...entry,code:'CLIN-1'}),/sudah ada/);
  assert.equal(target.length,4);
  assert.equal((await saveOnePPClinic(entry)).ok,true);
  await assert.rejects(saveOnePPClinic(entry),/sudah terdaftar/);
  assert.deepEqual((await onePPReview()).candidates,[]);

  source.push(['Klinik Lama Nama Alternatif','Alamat 1','Bandung','0811','Silvi','TRUE']);
  const [candidate]=(await onePPReview()).candidates;
  const merge={row:candidate.row,key:candidate.key,code:'CLIN-1',ae:'Silvi',phone:'0811',giveaway:'Yes',note:'Catatan baru',join:'Yes',injection:'Belum'};
  const review=await saveOnePPClinic({...merge,mode:'preview'});
  assert.deepEqual(review.fields.filter(field=>field.fill).map(field=>field.label),['AE']);
  await assert.rejects(saveOnePPClinic({...merge,mode:'merge',snapshot:'stale'}),/Data berubah/);
  assert.equal((await saveOnePPClinic({...merge,mode:'merge',snapshot:review.snapshot})).merged,true);
  assert.deepEqual(target[3],[1,'CLIN-1','Klinik Lama','No','Yes','Silvi','0811','Catatan awal','Sudah']);
  assert.equal(target.length,5);
  assert.deepEqual((await onePPReview()).candidates,[]);

  source.push(['Klinik Menunggu Akun','Alamat 4','Depok','0814','','TRUE']);
  const [pending]=(await onePPReview()).candidates;
  const pendingEntry={row:pending.row,key:pending.key,code:'-',ae:'',phone:'0814',giveaway:'No',join:'Yes',injection:'Belum'};
  await assert.rejects(saveOnePPClinic({...pendingEntry,injection:''}),/wajib diisi/);
  await assert.rejects(saveOnePPClinic({...pendingEntry,injection:'Sudah'}),/memerlukan ClinicCode/);
  assert.deepEqual(await saveOnePPClinic({...pendingEntry,mode:'preview'}),{duplicate:false});
  await saveOnePPClinic(pendingEntry);
  const reviewStatus=await onePPReview();
  assert.deepEqual(reviewStatus.candidates,[]);
  assert.equal(reviewStatus.injectionAvailable,true);
  assert.deepEqual(reviewStatus.followUp.missingCode.map(item=>item.name),['Klinik Menunggu Akun']);
  assert.deepEqual(reviewStatus.followUp.missingAe.map(item=>item.name),['Klinik Menunggu Akun']);
  assert.deepEqual(reviewStatus.followUp.pendingInjection.map(item=>item.name),['Klinik Baru']);
  assert.deepEqual(reviewStatus.followUp.injected.map(item=>item.name),['Klinik Lama']);
});
