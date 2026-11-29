export function validateAlertMinutes(minutes: number) {
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 2147483647) {
    throw new Error('أدخل مدة صحيحة أكبر من صفر بالدقائق.');
  }
  return minutes;
}

export function exceedsDwellLimit(enteredAt: string, endAt: string, minutes: number) {
  return new Date(endAt).getTime() > new Date(enteredAt).getTime() + minutes * 60000;
}