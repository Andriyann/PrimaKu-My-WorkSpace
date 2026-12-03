export const ADMIN_EMAIL='andrian.wicaksono@primaku.com';
export function isAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const normalized = email.toLowerCase();
  const additional = (process.env.ADDITIONAL_ADMIN_EMAILS || '')
    .split(',')
    .map(address => address.trim().toLowerCase())
    .filter(Boolean);
  return normalized === ADMIN_EMAIL || additional.includes(normalized);
}

export const cfg=()=>({url:(process.env.APP_URL||'http://localhost:3000').replace(/\/$/,''),client:process.env.GOOGLE_CLIENT_ID||'',secret:process.env.GOOGLE_CLIENT_SECRET||'',refresh:process.env.GOOGLE_REFRESH_TOKEN||'',session:process.env.SESSION_SECRET||'',personal:process.env.PERSONAL_SHEET_ID||'1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg',team:process.env.TEAM_SHEET_ID||'1I3qwpHDPSmXOFkb4FnHmBvNiAr6pxcJzD-hZIjV5kis',folder:process.env.PKS_ARCHIVE_FOLDER_ID||'1q4CUwnd0nIvj9xljSewMAaPLsbTLBfri',calendar:process.env.GOOGLE_CALENDAR_ID||'primary'});
export const TZ='Asia/Jakarta';
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const tabs={clinic:'Data Akuisisi Klinik',pks:'PKS Monitoring',task:'Daily Task',note:'Personal Notes',log:'Sync Log',conflict:'Sync Conflict',rekap:'Rekap PKS',dashboard:'Dashboard Data Klinik'};
export const a1=(tab,range)=>`'${tab.replaceAll("'","''")}'!${range}`;

export const onePPSource={id:'one-pp',parent:'acquisition',kind:'link',name:'List Klinik One PP',
  url:'https://docs.google.com/spreadsheets/d/1A9dcmkE13iO_RHI5sdloXdKDNy7rT1hpa3SVCRqLlz0/edit',
  preferredTab:'Konfirmasi List One Price'};
