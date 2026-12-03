import {createDecipheriv} from 'node:crypto';
import {crc32,gunzipSync} from 'node:zlib';
import {fail} from './security.js';

export const xml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[char]);

// DOCX stores its XML parts in a ZIP archive. Store entries uncompressed to preserve the template.
export function zip(parts){
  const files=[],directory=[];
  let offset=0,directorySize=0;
  for(const [name,content] of Object.entries(parts)){
    const path=Buffer.from(name),data=Buffer.from(content),checksum=crc32(data);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt32LE(checksum,14);
    local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(path.length,26);
    files.push(local,path,data);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    central.writeUInt16LE(20,6);
    central.writeUInt32LE(checksum,16);
    central.writeUInt32LE(data.length,20);
    central.writeUInt32LE(data.length,24);
    central.writeUInt16LE(path.length,28);
    central.writeUInt32LE(offset,42);
    directory.push(central,path);
    offset+=local.length+path.length+data.length;
    directorySize+=central.length+path.length;
  }
  const end=Buffer.alloc(22),entries=directory.length/2;
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries,8);
  end.writeUInt16LE(entries,10);
  end.writeUInt32LE(directorySize,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...files,...directory,end]);
}

export function privateDocxTemplate(template,keyName,message){
  let parts;
  return ()=>{
    if(parts)return parts;
    const key=Buffer.from(process.env[keyName]||'','base64');
    if(key.length!==32)throw fail(message,503);
    const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(template.iv,'base64'));
    decipher.setAuthTag(Buffer.from(template.tag,'base64'));
    const data=Buffer.concat([decipher.update(Buffer.from(template.data,'base64')),decipher.final()]);
    parts=Object.fromEntries(Object.entries(JSON.parse(gunzipSync(data))).map(([name,content])=>[name,Buffer.from(content,'base64')]));
    return parts;
  };
}
