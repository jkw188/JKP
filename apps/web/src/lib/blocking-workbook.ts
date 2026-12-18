import {
  blockCodeSchema, blockCreateSchema, blockingWeekdays, blockingWeekdaySchema,
  type Block, type BlockingImportBlock, type BlockingSchedule,
} from '@jkp/contracts';
import type { CellValue, Comment, Worksheet } from 'exceljs';
import {
  blockingDraftRowSchema, blockingWeekdayLabels, formatBlockingTime, type BlockingDraftRow,
} from './blocking';

const scheduleSheet = 'Blocking';
const guideSheet = 'Hướng dẫn';
const catalogSheetName = 'Danh mục khối';
const catalogColumns = ['Mã khối', 'Tên khối', 'Mô tả'];
const legacyColumns = ['Thứ (1–7)', 'Bắt đầu', 'Kết thúc', 'Mã khối', 'Ghi chú'];
const columnsPerDay = 3;
const dayColumn = (index: number) => index * columnsPerDay + 1;

function styleTable(sheet: Worksheet, widths: number[], textColumns: number[] = []) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  widths.forEach((width, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = width;
    if (textColumns.includes(index + 1)) column.numFmt = '@';
  });
  const header = sheet.getRow(1);
  header.height = 24;
  header.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle' };
  });
}

export async function downloadBlockingWorkbook(schedule: BlockingSchedule, blocks: Block[]) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(scheduleSheet);
  const catalog = new Map(blocks.map(block => [block.id, block.code]));
  const lastRow = Math.max(0, ...schedule.days.map(day => day.slots.length)) + 2;
  blockingWeekdays.forEach((weekday, index) => {
    const first = dayColumn(index);
    sheet.mergeCells(1, first, 1, first + columnsPerDay - 1);
    sheet.getCell(1, first).value = blockingWeekdayLabels[weekday];
    for (let line = 2; line <= lastRow; line++) {
      const row = sheet.getRow(line);
      row.height = 22;
      for (let column = first; column < first + columnsPerDay; column++) {
        const cell = row.getCell(column);
        const isCode = column === first + 2;
        cell.alignment = { vertical: 'middle', horizontal: isCode ? 'left' : 'center', wrapText: isCode };
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: isCode ? 'FFA8BDBF' : 'FFE2E8F0' } },
        };
      }
    }
    schedule.days.find(day => day.weekday === weekday)?.slots.forEach((slot, position) => {
      const code = catalog.get(slot.blockId);
      if (!code) throw new Error('Danh mục khối đã thay đổi. Tải lại lịch trước khi xuất.');
      const row = sheet.getRow(position + 2);
      row.getCell(first).value = formatBlockingTime(slot.startMinute);
      row.getCell(first + 1).value = formatBlockingTime(slot.endMinute);
      const blockCell = row.getCell(first + 2);
      blockCell.value = code;
      row.height = Math.max(row.height, 6 + 15 * Math.ceil(code.length / 17));
      if (slot.note) blockCell.note = slot.note;
    });
  });
  const widths = blockingWeekdays.flatMap(() => [9, 9, 20]);
  styleTable(sheet, widths, widths.map((_, index) => index + 1));
  blockingWeekdays.forEach((_, index) => {
    sheet.getCell(1, dayColumn(index)).alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const catalogSheet = workbook.addWorksheet(catalogSheetName);
  catalogSheet.addRow(catalogColumns);
  catalogSheet.addRows(blocks.map(block => [block.code, block.name, block.description ?? '']));
  styleTable(catalogSheet, [44, 36, 62], [1]);

  const guide = workbook.addWorksheet(guideSheet);
  guide.addRow(['Thứ (1–7)', 'Phiên bản lịch', 'Cách nhập']);
  const instructions = [
    'Mỗi thứ trong sheet Blocking có ba ô theo thứ tự: giờ bắt đầu, giờ kết thúc và mã khối.',
    'Nhập giờ theo HH:mm. Chỉ giờ kết thúc nhận 24:00.',
    'Thêm dòng ở Danh mục khối để tạo khối. Sửa tên hoặc mô tả ở dòng có cùng mã để cập nhật.',
    'Thêm bên dưới cùng thứ. Để xóa một khung giờ, xóa nội dung ba ô của khung đó.',
    'Ghi chú của khung giờ nằm trong ghi chú Excel ở ô mã khối.',
    'Mã mới chỉ có trong lịch sẽ dùng mã làm tên. JKP lưu danh mục trước khi lưu lịch.',
    'Nhập tệp trên JKP để tự động lưu khi không có xung đột khung giờ.',
  ];
  schedule.days.forEach((day, index) => guide.addRow([day.weekday, day.revision, instructions[index] ?? '']));
  styleTable(guide, [14, 20, 100]);

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'JKP-Blocking.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cellText(value: CellValue): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && 'richText' in value) return value.richText.map(run => run.text).join('');
  throw new Error('Chỉ dùng văn bản hoặc số trong ô, không dùng công thức.');
}

function cellTime(value: CellValue, date1904: boolean): string {
  if (typeof value !== 'number' && !(value instanceof Date)) {
    return cellText(value).trim().replace(/^(\d):/, '0$1:');
  }
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const minute = value instanceof Date ? (value.getTime() - epoch) / 60_000 : value * 1440;
  const rounded = Math.round(minute);
  if (rounded < 0 || rounded > 1440 || Math.abs(minute - rounded) > 0.000001) {
    throw new Error('Giờ phải theo phút nguyên trong khoảng 00:00 đến 24:00.');
  }
  return formatBlockingTime(rounded);
}

function noteText(note?: string | Comment): string {
  if (typeof note === 'string') return note;
  return note?.texts?.map(run => run.text).join('') ?? '';
}

function blankCells(values: CellValue[]) {
  return values.every(value => value == null || (typeof value === 'string' && !value.trim()));
}

function readBlockCode(rawCode: string) {
  // The older schedule uses a plus sign to group several codes in one time slot.
  const parts = rawCode.split(/\s*\+\s*/);
  const code = parts.length > 1 && parts.every(part => blockCodeSchema.safeParse(part).success)
    ? parts.join('_') : rawCode;
  const result = blockCodeSchema.safeParse(code);
  if (!result.success) throw new Error(rawCode ? result.error.issues[0].message : 'Nhập mã khối.');
  return result.data;
}

function readCatalog(sheet?: Worksheet) {
  const entries = new Map<string, BlockingImportBlock>();
  if (!sheet) return entries;
  if (!catalogColumns.every((title, index) => sheet.getCell(1, index + 1).value === title)) {
    throw new Error('Sheet Danh mục khối cần có các cột Mã khối, Tên khối và Mô tả.');
  }
  sheet.eachRow((row, line) => {
    if (line === 1) return;
    const values = catalogColumns.map((_, index) => row.getCell(index + 1).value);
    if (blankCells(values)) return;
    try {
      const code = readBlockCode(cellText(values[0]).trim());
      const result = blockCreateSchema.safeParse({ code, name: cellText(values[1]), description: cellText(values[2]) });
      if (!result.success) throw new Error(result.error.issues[0].message);
      if (entries.has(code)) throw new Error(`Mã khối “${code}” bị trùng.`);
      entries.set(code, result.data);
    } catch (error) {
      throw new Error(`Danh mục khối, dòng ${line}: ${error instanceof Error ? error.message : 'Dữ liệu không hợp lệ.'}`);
    }
  });
  return entries;
}

export async function readBlockingWorkbook(file: File, schedule: BlockingSchedule, blocks: Block[]) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw new Error('Chọn tệp .xlsx tối đa 5 MB.');
  }
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error('Không thể đọc tệp Excel. Hãy dùng mẫu tải từ JKP.');
  }
  const sheet = workbook.getWorksheet(scheduleSheet);
  const guide = workbook.getWorksheet(guideSheet);
  const legacy = sheet && legacyColumns.every((title, index) => sheet.getCell(1, index + 1).value === title);
  const weekly = sheet && blockingWeekdays.every((weekday, index) =>
    sheet.getCell(1, dayColumn(index)).value === blockingWeekdayLabels[weekday]);
  if (!sheet || !guide || (!legacy && !weekly)) {
    throw new Error('Tệp thiếu cấu trúc mẫu Blocking của JKP.');
  }
  if (schedule.days.some((day, index) => {
    const weekday = guide.getCell(index + 2, 1).value;
    const revision = guide.getCell(index + 2, 2).value;
    return (weekday !== day.weekday && weekday !== String(day.weekday)) ||
      (revision !== day.revision && revision !== String(day.revision));
  })) {
    throw new Error('Lịch trong tệp đã cũ. Tải mẫu mới để nhập theo phiên bản hiện tại.');
  }

  const catalog = new Set(blocks.map(block => block.code));
  const entries = readCatalog(workbook.getWorksheet(catalogSheetName));
  const rows: BlockingDraftRow[] = [];
  const date1904 = Boolean(workbook.properties.date1904);
  const timeRanges = new Map<number, { place: string; start: number; end: number }[]>();

  function addSlot(place: string, weekdayValue: CellValue, start: CellValue, end: CellValue, codeValue: CellValue, note: CellValue) {
    try {
      const weekday = blockingWeekdaySchema.safeParse(Number(cellText(weekdayValue)));
      if (!weekday.success) throw new Error('Thứ phải là số từ 1 đến 7.');
      const rawCode = cellText(codeValue).trim().toUpperCase();
      const blockCode = readBlockCode(rawCode);
      const draft = {
        weekday: weekday.data,
        startMinute: cellTime(start, date1904),
        endMinute: cellTime(end, date1904),
        blockCode,
        note: cellText(note),
      };
      const parsed = blockingDraftRowSchema.safeParse(draft);
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      if (!catalog.has(blockCode) && !entries.has(blockCode)) {
        entries.set(blockCode, { code: blockCode, name: rawCode, createOnly: true });
      }
      const ranges = timeRanges.get(draft.weekday) ?? [];
      ranges.push({
        place, start: parsed.data.startMinute, end: parsed.data.endMinute,
      });
      timeRanges.set(draft.weekday, ranges);
      rows.push(draft);
    } catch (error) {
      throw new Error(`${place}: ${error instanceof Error ? error.message : 'Dữ liệu không hợp lệ.'}`);
    }
  }

  sheet.eachRow((row, line) => {
    if (line === 1) return;
    if (legacy) {
      const values = legacyColumns.map((_, index) => row.getCell(index + 1).value);
      if (!blankCells(values)) addSlot(`Dòng ${line}`, values[0], values[1], values[2], values[3], values[4]);
      return;
    }
    blockingWeekdays.forEach((weekday, index) => {
      const first = dayColumn(index);
      const start = row.getCell(first).value;
      const end = row.getCell(first + 1).value;
      const blockCell = row.getCell(first + 2);
      if (blankCells([start, end, blockCell.value])) return;
      addSlot(`${blockingWeekdayLabels[weekday]}, dòng ${line}`, weekday, start, end, blockCell.value, noteText(blockCell.note));
    });
  });
  for (const ranges of timeRanges.values()) {
    ranges.sort((a, b) => a.start - b.start);
    ranges.forEach((range, index) => {
      if (index && range.start < ranges[index - 1].end) {
        throw new Error(`${ranges[index - 1].place} và ${range.place} bị chồng giờ.`);
      }
    });
  }
  return {
    blocks: [...entries.values()],
    rows: rows.sort((a, b) => a.weekday - b.weekday || a.startMinute.localeCompare(b.startMinute)),
  };
}
