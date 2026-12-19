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

const sampleRows: Array<{
  field: string;
  goal: string;
  action: string;
  targets: Partial<Record<PeriodType, string>>;
  note: string;
  block: string;
}> = [
  {
    field: 'Sức khỏe tinh thần',
    goal: '- An yên, vui vẻ, hiểu biết\n- Tâm lý vững vàng\n- Kỷ luật cao',
    action: 'Đọc sách',
    targets: {
      TRIENNIALLY: '36 cuốn',
      YEAR: '12 cuốn',
      QUARTER: '3 cuốn',
      MONTH: '1 cuốn',
      WEEK: '1/4 cuốn',
      DAY: '15–30 phút đọc sách',
    },
    note: 'Ghi nhận trong Action Log khi hoàn thành chương/cuốn.',
    block: 'LONG BREAK',
  },
  {
    field: 'Sức khỏe tinh thần',
    goal: '- An yên, vui vẻ, hiểu biết\n- Tâm lý vững vàng\n- Kỷ luật cao',
    action: 'Viết nhật ký',
    targets: {
      TRIENNIALLY: 'Duy trì 3 năm',
      YEAR: 'Duy trì 1 năm',
      QUARTER: 'Duy trì 3 tháng',
      MONTH: 'Duy trì 1 tháng',
      WEEK: 'Duy trì 7 ngày',
      DAY: '3 điều biết ơn trong ngày',
    },
    note: '',
    block: 'LONG BREAK',
  },
  {
    field: 'Sức khỏe thể chất',
    goal: '- Khỏe mạnh, vóc dáng lý tưởng\n- Duy trì lượng mỡ thấp',
    action: 'Thể hình',
    targets: {
      TRIENNIALLY: 'Duy trì 3 năm',
      YEAR: 'Duy trì 1 năm',
      QUARTER: 'Duy trì 3 tháng',
      MONTH: 'Duy trì 1 tháng',
      WEEK: '6 buổi gym + 1 buổi nhảy dây',
      DAY: 'T2–T7 gym; Chủ nhật nhảy dây',
    },
    note: 'Chủ nhật đo InBody định kỳ.',
    block: 'HEALTH',
  },
];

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

export async function downloadActionPlanWorkbook(plan?: ActionPlanDto) {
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

  ['A1', 'B1', 'C1', 'D1', 'J1'].forEach(ref => styleHeaderCell(sheet.getCell(ref), 'FF312E81'));
  ['C2', 'D2', 'E2', 'F2', 'G2', 'H2', 'I2'].forEach(ref => styleHeaderCell(sheet.getCell(ref), 'FF4F46E5'));
  styleHeaderCell(sheet.getCell('K1'), 'FF18324D');

  const hasPlanData = Boolean(plan && plan.actions.length > 0);
  const rowsToWrite = hasPlanData && plan
    ? (() => {
      const goalsById = new Map(plan.goals.map(goal => [goal.id, goal.name]));
      const fieldOrder = new Map(plan.fields.map((field, index) => [field.id, { name: field.name, index }]));
      return [...plan.actions]
        .sort((a, b) => {
          const fieldA = fieldOrder.get(a.fieldId);
          const fieldB = fieldOrder.get(b.fieldId);
          const byField = (fieldA?.index ?? 0) - (fieldB?.index ?? 0);
          if (byField !== 0) return byField;
          const goalA = a.goalId ? (goalsById.get(a.goalId) ?? '') : '\uffff';
          const goalB = b.goalId ? (goalsById.get(b.goalId) ?? '') : '\uffff';
          const byGoal = goalA.localeCompare(goalB, 'vi');
          if (byGoal !== 0) return byGoal;
          return a.name.localeCompare(b.name, 'vi');
        })
        .map(action => ({
          field: fieldOrder.get(action.fieldId)?.name ?? '',
          goal: action.goalId ? (goalsById.get(action.goalId) ?? '') : '',
          action: action.name,
          targets: action.targets,
          note: action.note ?? '',
          block: action.blockLabel ?? '',
        }));
    })()
    : sampleRows;

  const fieldIndexMap = new Map<string, number>();
  let nextFieldIndex = 0;

  let currentRow = 3;
  const fieldSpans: Array<{ start: number; end: number }> = [];
  const goalSpans: Array<{ start: number; end: number }> = [];
  let prevField = '';
  let prevGoalKey = '';

  rowsToWrite.forEach((entry, idx) => {
    if (!fieldIndexMap.has(entry.field)) {
      fieldIndexMap.set(entry.field, nextFieldIndex);
      nextFieldIndex += 1;
    }
    const colorHex = fieldColorPalette[fieldIndexMap.get(entry.field)! % fieldColorPalette.length].hex;
    const row = sheet.getRow(currentRow);
    row.getCell(1).value = entry.field;
    row.getCell(2).value = entry.goal;
    row.getCell(3).value = entry.action;
    periodColumnOrder.forEach((periodType, offset) => {
      row.getCell(4 + offset).value = entry.targets[periodType] ?? '';
    });
    row.getCell(10).value = entry.note;
    row.getCell(11).value = entry.block;

    for (let col = 1; col <= 11; col += 1) {
      styleDataCell(row.getCell(col), colorHex, col === 1 || col === 3, col === 11 ? 'center' : 'left');
    }
    const lineCount = Math.max(
      1,
      entry.goal.split('\n').length,
      Math.ceil(entry.note.length / 34),
      Math.ceil((entry.targets.DAY ?? '').length / 28),
    );
    row.height = Math.max(24, lineCount * 17 + 8);

    const goalKey = `${entry.field}::${entry.goal}`;
    if (idx === 0 || entry.field !== prevField) {
      fieldSpans.push({ start: currentRow, end: currentRow });
    } else {
      fieldSpans[fieldSpans.length - 1].end = currentRow;
    }
    if (idx === 0 || goalKey !== prevGoalKey) {
      goalSpans.push({ start: currentRow, end: currentRow });
    } else {
      goalSpans[goalSpans.length - 1].end = currentRow;
    }

    prevField = entry.field;
    prevGoalKey = goalKey;
    currentRow += 1;
  });

  for (const span of fieldSpans) {
    if (span.end > span.start) sheet.mergeCells(span.start, 1, span.end, 1);
  }
  for (const span of goalSpans) {
    if (span.end > span.start) sheet.mergeCells(span.start, 2, span.end, 2);
  }

  const guide = workbook.addWorksheet(guideSheetName);
  guide.getColumn(1).width = 24;
  guide.getColumn(2).width = 96;
  guide.addRow(['Mục', 'Hướng dẫn sử dụng']);
  styleHeaderCell(guide.getCell('A1'), 'FF115E59');
  styleHeaderCell(guide.getCell('B1'), 'FF115E59');
  const guideRows = [
    ['Cấu trúc sheet', 'Giữ nguyên tên sheet "Action Plan" và hàng tiêu đề Field, GOAL, ACTION, TRIENNIALLY..DAILY, NOTE, BLOCK.'],
    ['Gộp ô (Merge)', 'Bạn có thể gộp ô cột Field và GOAL cho nhiều Action cùng nhóm (hoặc bỏ trống ô dưới để tự kế thừa nhóm phía trên).'],
    ['Tương thích file cũ', 'JKP tự nhận cột BLOCK dù đặt ở cột K hoặc cột M, và nhận cả tên cột TRIENNIALY hoặc TRIENNIALLY.'],
    ['Cơ chế Import', 'Action cùng Lĩnh vực + cùng Tên sẽ được cập nhật; Lĩnh vực, Mục tiêu và Action mới sẽ được tự động tạo thêm (không xóa dữ liệu cũ).'],
    ['Chu kỳ 3 năm', 'Mỗi Action áp dụng cho toàn bộ kế hoạch 3 năm. Chọn ngày bắt đầu kế hoạch ngay trên trang Action Plan để tạo lịch Daily..Triennially.'],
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
  link.download = hasPlanData ? 'JKP-Action-Plan.xlsx' : 'JKP-Action-Plan-Template.xlsx';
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
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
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
  let currentGoal: string | null = null;

  for (let rowIndex = columns.headerEndRow + 1; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    const rawField = readCellString(row.getCell(columns.field).value).trim();
    const rawGoal = columns.goal ? readCellString(row.getCell(columns.goal).value).trim() : '';
    const rawAction = readCellString(row.getCell(columns.action).value).trim();

    if (rawField) {
      if (rawField !== currentField) {
        currentField = rawField;
        currentGoal = rawGoal || null;
      } else if (rawGoal) {
        currentGoal = rawGoal;
      }
    } else if (rawGoal) {
      currentGoal = rawGoal;
    }

    if (!rawAction) continue;

    if (!currentField) {
      throw new Error(`Dòng ${rowIndex}: Action "${rawAction}" thiếu tên Lĩnh vực (Field).`);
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
      goalName: columns.goal ? currentGoal : undefined,
      name: rawAction,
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
    throw new Error('Không có dòng Action hợp lệ nào trong tệp Excel.');
  }

  return rows;
}
