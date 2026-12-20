import {
  actionPlanImportRowSchema,
  type ActionPlanDto,
  type ActionPlanImportRow,
  type PeriodType,
} from '@jkp/contracts';
import type { CellValue, Worksheet } from 'exceljs';
import { fieldColorPalette, periodColumnOrder } from './action-management';

const actionPlanSheetName = 'Action Plan';
const guideSheetName = 'Hướng dẫn';

function styleHeaderCell(cell: import('exceljs').Cell, argb: string) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };
}

function styleDataCell(cell: import('exceljs').Cell, argb: string, bold = false, horizontal: 'left' | 'center' = 'left') {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
  cell.font = { bold, color: { argb: 'FF0F172A' }, size: 10 };
  cell.alignment = { vertical: 'middle', horizontal, wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFD6DFEA' } },
    left: { style: 'thin', color: { argb: 'FFD6DFEA' } },
    bottom: { style: 'thin', color: { argb: 'FFD6DFEA' } },
    right: { style: 'thin', color: { argb: 'FFD6DFEA' } },
  };
}

export async function downloadActionPlanWorkbook(plan: ActionPlanDto) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(actionPlanSheetName);

  sheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];

  const widths = [22, 34, 28, 22, 22, 24, 24, 26, 30, 36, 18];
  widths.forEach((width, index) => {
    const col = sheet.getColumn(index + 1);
    col.width = width;
    col.numFmt = '@';
  });

  sheet.mergeCells('A1:A2');
  sheet.mergeCells('B1:B2');
  sheet.mergeCells('D1:I1');
  sheet.mergeCells('J1:J2');
  sheet.mergeCells('K1:K2');

  sheet.getCell('A1').value = 'Field';
  sheet.getCell('B1').value = 'GOAL';
  sheet.getCell('C1').value = '';
  sheet.getCell('C2').value = 'ACTION';
  sheet.getCell('D1').value = 'Quantity/Quality (Estimate)';
  sheet.getCell('D2').value = 'TRIENNIALLY';
  sheet.getCell('E2').value = 'YEARLY';
  sheet.getCell('F2').value = 'QUARTERLY';
  sheet.getCell('G2').value = 'MONTHLY';
  sheet.getCell('H2').value = 'WEEKLY';
  sheet.getCell('I2').value = 'DAILY';
  sheet.getCell('J1').value = 'NOTE';
  sheet.getCell('K1').value = 'BLOCK';

  sheet.getRow(1).height = 24;
  sheet.getRow(2).height = 24;

  ['A1', 'B1', 'C1', 'D1', 'J1', 'K1'].forEach(ref => styleHeaderCell(sheet.getCell(ref), 'FF115E59'));
  ['C2', 'D2', 'E2', 'F2', 'G2', 'H2', 'I2'].forEach(ref => styleHeaderCell(sheet.getCell(ref), 'FF0F766E'));

  let currentRow = 3;
  plan.fields.forEach((field, fieldIndex) => {
    const fieldGoals = plan.goals.filter(goal => goal.fieldIds.includes(field.id));
    const fieldActions = plan.actions.filter(action => action.fieldId === field.id);
    const goalLines = fieldGoals.map(goal => `- ${goal.name.replace(/\s*[\r\n]+\s*/g, ' ')}`);
    const goalLineCount = goalLines.reduce((count, line) => count + Math.ceil(line.length / (widths[1] - 2)), 0);
    const rowCount = Math.max(fieldActions.length, 1);
    const goalHeightPerRow = Math.ceil((goalLineCount * 17 + 8) / rowCount);
    const colorHex = fieldColorPalette[fieldIndex % fieldColorPalette.length].hex;
    const firstRow = currentRow;

    for (let i = 0; i < rowCount; i += 1) {
      const action = fieldActions[i];
      const row = sheet.getRow(currentRow);
      if (i === 0) {
        row.getCell(1).value = field.name;
        row.getCell(2).value = goalLines.join('\n');
      }
      row.getCell(3).value = action?.name ?? '';
      periodColumnOrder.forEach((periodType, offset) => {
        row.getCell(4 + offset).value = action?.targets[periodType] ?? '';
      });
      const note = action?.note ?? '';
      row.getCell(10).value = note;
      row.getCell(11).value = action?.blocks.length
        ? action.blocks.map(block => block.code).join(' / ')
        : action?.blockLabel ?? '';

      for (let col = 1; col <= 11; col += 1) {
        styleDataCell(row.getCell(col), colorHex, col === 1 || col === 3, col === 11 ? 'center' : 'left');
      }
      const lineCount = Math.max(Math.ceil(note.length / 34), Math.ceil((action?.targets.DAY ?? '').length / 28));
      row.height = Math.min(409, Math.max(24, goalHeightPerRow, lineCount * 17 + 8));
      currentRow += 1;
    }

    if (rowCount > 1) {
      sheet.mergeCells(firstRow, 1, currentRow - 1, 1);
      sheet.mergeCells(firstRow, 2, currentRow - 1, 2);
    }
  });

  const guide = workbook.addWorksheet(guideSheetName);
  guide.getColumn(1).width = 24;
  guide.getColumn(2).width = 96;
  guide.addRow(['Mục', 'Hướng dẫn sử dụng']);
  styleHeaderCell(guide.getCell('A1'), 'FF115E59');
  styleHeaderCell(guide.getCell('B1'), 'FF115E59');
  const guideRows = [
    ['Cấu trúc sheet', 'Giữ nguyên tên sheet "Action Plan" và hàng tiêu đề Field, GOAL, ACTION, TRIENNIALLY..DAILY, NOTE, BLOCK.'],
    ['Cột Field', 'Có thể gộp ô cột Field cho nhiều Action cùng lĩnh vực hoặc để trống các ô bên dưới để dùng lĩnh vực ở trên.'],
    ['Cột GOAL', 'Nhập các mục tiêu của lĩnh vực trong một ô. Mỗi mục tiêu nằm trên một dòng bắt đầu bằng "- ". Có thể để trống ACTION nếu chỉ nhập mục tiêu.'],
    ['Cột BLOCK', 'Có thể điền nhiều mã Block ngăn cách bằng dấu "/" (VD: LONG BREAK / BRD). Block chưa có sẽ được tự động tạo trong Danh mục khối.'],
    ['Cơ chế Import', 'Action cùng Lĩnh vực + cùng Tên sẽ được cập nhật; Lĩnh vực, Mục tiêu và Action mới sẽ được tự động thêm.'],
  ];
  guideRows.forEach(([topic, detail]) => {
    const row = guide.addRow([topic, detail]);
    row.height = 24;
    row.getCell(1).font = { bold: true };
    row.getCell(2).alignment = { wrapText: true, vertical: 'middle' };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'JKP-Action-Plan.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readCellString(value: CellValue): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map(part => part.text).join('');
    if ('text' in value && typeof value.text === 'string') return value.text;
    if ('result' in value) return readCellString(value.result as CellValue);
  }
  return '';
}

function normalizeHeader(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

interface ColumnMap {
  headerEndRow: number;
  field: number;
  goal?: number;
  action: number;
  targets: Partial<Record<PeriodType, number>>;
  note?: number;
  block?: number;
}

function detectColumns(sheet: Worksheet): ColumnMap {
  let field: number | undefined;
  let goal: number | undefined;
  let action: number | undefined;
  let note: number | undefined;
  let block: number | undefined;
  const targets: Partial<Record<PeriodType, number>> = {};
  let headerEndRow = 1;

  const maxScanRow = Math.min(sheet.rowCount || 3, 5);
  for (let rowIndex = 1; rowIndex <= maxScanRow; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    if (field && action) {
      const fieldCell = row.getCell(field);
      if (fieldCell.master === fieldCell && readCellString(fieldCell.value).trim()) break;
    }
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      if (cell.master.col !== cell.col) return;
      const label = normalizeHeader(readCellString(cell.value));
      if (!label) return;
      if (label === 'FIELD' || label === 'LĨNH VỰC') {
        field = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'GOAL' || label === 'MỤC TIÊU') {
        goal = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'ACTION' || label === 'HÀNH ĐỘNG') {
        action = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'TRIENNIALLY' || label === 'TRIENNIALY' || label === '3 NĂM') {
        targets.TRIENNIALLY = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'YEARLY' || label === 'NĂM') {
        targets.YEAR = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'QUARTERLY' || label === 'QUÝ') {
        targets.QUARTER = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'MONTHLY' || label === 'THÁNG') {
        targets.MONTH = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'WEEKLY' || label === 'TUẦN') {
        targets.WEEK = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'DAILY' || label === 'NGÀY') {
        targets.DAY = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'NOTE' || label === 'GHI CHÚ') {
        note = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      } else if (label === 'BLOCK' || label === 'KHỐI') {
        block = colNumber;
        headerEndRow = Math.max(headerEndRow, rowIndex);
      }
    });
  }

  if (!field || !action) {
    throw new Error('Không tìm thấy cột "Field" và "ACTION" trong sheet Action Plan. Hãy dùng mẫu tải từ JKP.');
  }

  return { headerEndRow, field, goal, action, targets, note, block };
}

export async function readActionPlanWorkbook(file: File): Promise<ActionPlanImportRow[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw new Error('Chọn tệp .xlsx tối đa 5 MB.');
  }

  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error('Không thể đọc tệp Excel. Hãy kiểm tra định dạng .xlsx hoặc dùng mẫu tải từ JKP.');
  }

  const sheet = workbook.worksheets.find(ws => ws.name.trim().toLowerCase() === actionPlanSheetName.toLowerCase())
    ?? workbook.worksheets[0];
  if (!sheet) {
    throw new Error('Tệp Excel không có sheet dữ liệu.');
  }

  const columns = detectColumns(sheet);
  const rows: ActionPlanImportRow[] = [];
  let currentField = '';

  for (let rowIndex = columns.headerEndRow + 1; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    const rawField = readCellString(row.getCell(columns.field).value).trim();
    const goalCell = columns.goal ? row.getCell(columns.goal) : undefined;
    const rawGoal = goalCell && goalCell.master === goalCell ? readCellString(goalCell.value).trim() : '';
    const rawAction = readCellString(row.getCell(columns.action).value).trim();

    if (rawField) currentField = rawField;
    if (!rawAction && !rawGoal) continue;

    if (!currentField) {
      throw new Error(`Dòng ${rowIndex}: Thiếu tên lĩnh vực (Field).`);
    }

    const targets: Partial<Record<PeriodType, string | null>> = {};
    for (const periodType of periodColumnOrder) {
      const colNumber = columns.targets[periodType];
      if (!colNumber) continue;
      const value = readCellString(row.getCell(colNumber).value).trim();
      targets[periodType] = value || null;
    }

    const note = columns.note ? (readCellString(row.getCell(columns.note).value).trim() || null) : undefined;
    const blockLabel = columns.block ? (readCellString(row.getCell(columns.block).value).trim() || null) : undefined;

    const candidate = {
      fieldName: currentField,
      goalName: rawGoal || undefined,
      name: rawAction || undefined,
      note,
      blockLabel,
      targets: Object.keys(targets).length > 0 ? targets : undefined,
    };

    const parsed = actionPlanImportRowSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new Error(`Dòng ${rowIndex}: ${parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.'}`);
    }
    rows.push(parsed.data);
  }

  if (rows.length === 0) {
    throw new Error('Không có mục tiêu hoặc Action hợp lệ nào trong tệp Excel.');
  }

  return rows;
}
