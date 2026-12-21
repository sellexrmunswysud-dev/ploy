export const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatThaiMonth(fiscalMonth: string): string {
  const parts = fiscalMonth.split('-');
  if (parts.length !== 2) return fiscalMonth;
  const year = Number(parts[0]) + 543;
  const monthIndex = Number(parts[1]) - 1;
  const monthName = THAI_MONTHS[monthIndex] || parts[1];
  return `${monthName} ${year}`;
}

export function getPrevMonthEndLabel(fiscalMonth: string): string {
  const parts = fiscalMonth.split('-');
  if (parts.length !== 2) return fiscalMonth;
  let y = Number(parts[0]);
  let m = Number(parts[1]) - 1;
  if (m === 0) {
    m = 12;
    y -= 1;
  }
  const lastDay = new Date(y, m, 0).getDate();
  const thaiYearShort = String(y + 543).slice(-2);
  return `${lastDay} ${THAI_MONTHS[m - 1]}.${thaiYearShort}`;
}

export function getCurrentMonthEndLabel(fiscalMonth: string): string {
  const parts = fiscalMonth.split('-');
  if (parts.length !== 2) return fiscalMonth;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const lastDay = new Date(y, m, 0).getDate();
  const thaiYearShort = String(y + 543).slice(-2);
  return `${lastDay} ${THAI_MONTHS[m - 1]} ${thaiYearShort}`;
}

export function formatThaiDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]) + 543;
  const monthIndex = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  return `${day} ${THAI_MONTHS_SHORT[monthIndex] || parts[1]} ${year}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = '\uFEFF' + rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function processAttachmentFile(
  file: File
): Promise<{ dataUrl: string; fileSize: number; fileType: string }> {
  const maxBytes = 420 * 1024; // Safe under 600KB base64 limit
  if (file.type.startsWith('image/')) {
    const compressed = await compressImageToDataUrl(file, 1280, 0.78);
    const approxBytes = Math.round((compressed.length * 3) / 4);
    if (approxBytes > 480 * 1024) {
      throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินไป กรุณาเลือกไฟล์ที่เล็กกว่านี้');
    }
    return {
      dataUrl: compressed,
      fileSize: approxBytes,
      fileType: 'image/jpeg',
    };
  }
  if (file.size > maxBytes) {
    throw new Error('ไฟล์แนบต้องมีขนาดไม่เกิน 420 KB (สำหรับเอกสาร PDF/Excel ขนาดใหญ่ แนะนำให้ใช้ลิงก์อ้างอิงเอกสาร)');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });
  return {
    dataUrl,
    fileSize: file.size,
    fileType: file.type || 'application/octet-stream',
  };
}

async function compressImageToDataUrl(
  file: File,
  maxDimension: number,
  quality: number
): Promise<string> {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
      image.src = imgUrl;
    });
    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAllYearMonthOptions(
  selectedMonth: string,
  extraMonths: string[] = []
): string[] {
  const years = new Set<number>([2026]);
  const todayYear = Number(getTodayIsoDate().slice(0, 4));
  if (todayYear >= 2000 && todayYear <= 2100) years.add(todayYear);

  const selectedYear = Number(selectedMonth.slice(0, 4));
  if (selectedYear >= 2000 && selectedYear <= 2100) years.add(selectedYear);

  extraMonths.forEach((m) => {
    if (m && m.length >= 4) {
      const y = Number(m.slice(0, 4));
      if (y >= 2000 && y <= 2100) years.add(y);
    }
  });

  const sortedYears = Array.from(years).sort((a, b) => b - a);
  const options: string[] = [];
  for (const year of sortedYears) {
    for (let month = 1; month <= 12; month += 1) {
      options.push(`${year}-${String(month).padStart(2, '0')}`);
    }
  }
  return options;
}

export function getDaysOverdue(recordDate: string, dueDate?: string): number {
  const refDateStr = dueDate && dueDate.length === 10 ? dueDate : recordDate;
  if (!refDateStr || refDateStr.length !== 10) return 0;
  const [ry, rm, rd] = refDateStr.split('-').map(Number);
  const [ty, tm, td] = getTodayIsoDate().split('-').map(Number);
  if (!ry || !rm || !rd || !ty || !tm || !td) return 0;
  const refMs = Date.UTC(ry, rm - 1, rd);
  const todayMs = Date.UTC(ty, tm - 1, td);
  return Math.floor((todayMs - refMs) / (1000 * 60 * 60 * 24));
}

