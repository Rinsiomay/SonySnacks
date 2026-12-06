// Tanggal usaha hari ini di zona Asia/Jakarta: ymd untuk respons, date untuk kolom DATE.
export function businessDateToday() {
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    return { ymd, date: new Date(`${ymd}T00:00:00Z`) };
}
