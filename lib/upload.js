import {access} from './google.js';
import {workspaceFolders} from './folders.js';
import {fail} from './security.js';

export async function uploadDocument(entry){
  const name=String(entry.name||'').trim();
  if(!name||name.length>160||typeof entry.data!=='string'||entry.data.length>4000000)throw fail('Nama atau ukuran file tidak valid');
  const {items}=await workspaceFolders();
  if(!items.some(item=>item.id===entry.parent&&item.kind==='folder'))throw fail('Folder tujuan tidak ditemukan');
  const token=await access();
  const headers={Authorization:'Bearer '+token};
  const start=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink',{
    method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({name})
  });
  if(!start.ok)throw fail('Periksa aktivasi Google Drive API dan izin unggah akun kerja.',502);
  const location=new URL(start.headers.get('location'));
  if(location.origin!=='https://www.googleapis.com')throw fail('Tujuan unggah tidak valid',502);
  const uploaded=await fetch(location,{method:'PUT',headers:{...headers,'Content-Type':entry.mime||'application/octet-stream'},body:Buffer.from(entry.data,'base64')});
  if(!uploaded.ok)throw fail('Google Drive gagal menerima file',502);
  const file=await uploaded.json();
  const url=file.webViewLink||'https://drive.google.com/open?id='+encodeURIComponent(file.id);
  try{return await workspaceFolders({name,parent:entry.parent,kind:'link',url});}
  catch(error){
    throw fail('File tersimpan di Drive. Tautkan file ini ke folder: '+url,502);
  }
}
