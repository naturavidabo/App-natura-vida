export function makeReleaseEnv(base){
 const prod=base('SUPABASE_URL')?.replace(/\/$/,'')==='https://ptdvawqjvlsqqynqdxdy.supabase.co';
 return key=>{
  const value=base(key);
  if(value!==undefined&&value!==null&&value!=='')return value;
  if(!prod)return '';
  if(key==='NV_READ_ENABLED')return 'true';
  if(key==='NV_READ_ALLOWED_ORIGINS')return 'https://naturavidabo.github.io';
  return '';
 };
}
