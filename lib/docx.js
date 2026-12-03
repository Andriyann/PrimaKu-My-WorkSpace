import {crc32} from 'node:zlib';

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
