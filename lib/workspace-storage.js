import {cfg} from './config.js';
import {google} from './google.js';

export async function workspaceStorage(title, headers,{readOnly=false}={}){
  const {personal}=cfg();
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(personal);
  const exists=async()=>(await google(base+'?fields=sheets.properties.title')).sheets.some(sheet=>sheet.properties.title===title);
  if(!await exists()){
    if(readOnly)return null;
    const sheetId=crypto.getRandomValues(new Uint32Array(1))[0]>>>1;
    try{
      await google(base+':batchUpdate','POST',{requests:[
        {addSheet:{properties:{sheetId,title,hidden:true}}},
        {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},
          rows:[{values:headers.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}
      ]});
    }catch(error){
      if(!await exists())throw error;
    }
  }
  return personal;
}
