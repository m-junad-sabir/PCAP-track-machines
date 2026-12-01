import * as ExcelJS from 'exceljs';
import { readFileSync } from 'fs';
import PDFDocument = require('pdfkit');
import { join } from 'path';

const ASSET_DIR = join(__dirname, '../../assets');
const GOVT_LOGO_PATH = join(ASSET_DIR, 'Govt.png');
const PCAP_LOGO_PATH = join(ASSET_DIR, 'pcaplogo.png');
const NESPAK_LOGO_PATH = join(ASSET_DIR, 'nespak-logo.jpg');
const FOREST = 'FF183D32';
const MUTED = 'FF65756B';
const GENERATED_AT = () => new Date().toLocaleString('en-GB');

export interface ReportColumn {
  header: string;
  key: string;
  width: number;
}

export type ReportCell = string | number | boolean | Date | null | undefined;

export function addBrandedWorksheet(
  workbook: ExcelJS.Workbook,
  name: string,
  title: string,
  columns: ReportColumn[],
  records: Array<Record<string, ReportCell>>,
) {
  const generatedAt = GENERATED_AT();
  const worksheet = workbook.addWorksheet(name);
  worksheet.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }];
  worksheet.columns = columns.map(({ key, width }) => ({ key, width }));
  worksheet.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: '1:5',
    margins: { left: 0.25, right: 0.25, top: 0.45, bottom: 0.65, header: 0.2, footer: 0.3 },
  };
  worksheet.headerFooter.oddHeader = '&LGOVERNMENT OF THE PUNJAB  |  PCAP';
  worksheet.headerFooter.evenHeader = worksheet.headerFooter.oddHeader;
  worksheet.headerFooter.oddFooter = '&LConfidential · Internal Use&CPage &P of &N';
  worksheet.headerFooter.evenFooter = worksheet.headerFooter.oddFooter;
  worksheet.headerFooter.differentFirst = false;
  worksheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: Math.max(5, records.length + 5), column: columns.length },
  };

  worksheet.mergeCells(1, 3, 1, columns.length);
  worksheet.mergeCells(2, 3, 2, columns.length);
  worksheet.mergeCells(3, 3, 3, columns.length);
  worksheet.getRow(1).height = 30;
  worksheet.getRow(2).height = 21;
  worksheet.getRow(3).height = 19;
  worksheet.getCell(1, 3).value = title;
  worksheet.getCell(1, 3).font = { name: 'Arial', size: 18, bold: true, color: { argb: FOREST } };
  worksheet.getCell(2, 3).value = 'GOVERNMENT OF THE PUNJAB  |  PUNJAB CLEAN AIR PROGRAM';
  worksheet.getCell(2, 3).font = { name: 'Arial', size: 9, bold: true, color: { argb: MUTED } };
  worksheet.getCell(3, 3).value = `Generated: ${generatedAt}  |  Records: ${records.length}`;
  worksheet.getCell(3, 3).font = { name: 'Arial', size: 9, color: { argb: MUTED } };
  const govtLogoId = workbook.addImage({ filename: GOVT_LOGO_PATH, extension: 'png' });
  const pcapLogoId = workbook.addImage({ filename: PCAP_LOGO_PATH, extension: 'png' });
  const nespakLogoId = workbook.addImage({ filename: NESPAK_LOGO_PATH, extension: 'jpeg' });
  worksheet.addImage(govtLogoId, { tl: { col: 0, row: 0.2 }, ext: { width: 55, height: 55 } });
  worksheet.addImage(pcapLogoId, { tl: { col: 0.55, row: 0.15 }, ext: { width: 65, height: 65 } });

  const heading = worksheet.getRow(5);
  heading.values = [undefined, ...columns.map(({ header }) => header)];
  heading.height = 26;
  heading.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  heading.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FOREST } };
  heading.alignment = { vertical: 'middle', wrapText: true };
  heading.eachCell({ includeEmpty: true }, (cell) => {
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFB79A5A' } } };
  });

  records.forEach((record) => worksheet.addRow(record));
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber < 6) return;
    row.height = 21;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: 'Arial', size: 9, color: { argb: 'FF34483C' } };
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE0E7E0' } } };
      if (rowNumber % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F6F2' } };
      }
    });
  });

  const footerRow = worksheet.rowCount + 2;
  worksheet.getRow(footerRow).height = 22;
  worksheet.getRow(footerRow + 1).height = 20;
  worksheet.mergeCells(footerRow, 3, footerRow, columns.length);
  worksheet.mergeCells(footerRow + 1, 3, footerRow + 1, columns.length);
  worksheet.getCell(footerRow, 3).value = 'NATIONAL ENGINEERING SERVICES PAKISTAN';
  worksheet.getCell(footerRow, 3).font = { name: 'Arial', size: 9, bold: true, color: { argb: FOREST } };
  worksheet.getCell(footerRow + 1, 3).value = `PCAP Farm Machinery Monitoring  ·  Generated ${generatedAt}`;
  worksheet.getCell(footerRow + 1, 3).font = { name: 'Arial', size: 8, color: { argb: MUTED } };
  worksheet.addImage(nespakLogoId, { tl: { col: 0, row: footerRow - 0.2 }, ext: { width: 130, height: 45 } });
  worksheet.pageSetup.printArea = `A1:${worksheet.getCell(footerRow + 1, columns.length).address}`;
  return worksheet;
}

export function createBrandedPdf(title: string) {
  const generatedAt = GENERATED_AT();
  const govtLogo = Buffer.from(readFileSync(GOVT_LOGO_PATH));
  const pcapLogo = Buffer.from(readFileSync(PCAP_LOGO_PATH));
  const nespakLogo = Buffer.from(readFileSync(NESPAK_LOGO_PATH));
  const pdf = new PDFDocument({
    size: 'A4',
    margins: { top: 116, bottom: 76, left: 44, right: 44 },
    bufferPages: true,
  });
  pdf.info.Title = title;
  pdf.info.Author = 'National Engineering Services Pakistan';
  pdf.info.Subject = 'PCAP Farm Machinery Monitoring';

  const finish = () => {
    const pages = pdf.bufferedPageRange();
    for (let pageIndex = pages.start; pageIndex < pages.start + pages.count; pageIndex += 1) {
      pdf.switchToPage(pageIndex);
      const pageHeight = pdf.page.height;
      const pageWidth = pdf.page.width;
      const cursorX = pdf.x;
      const cursorY = pdf.y;
      const bottomMargin = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      pdf.x = 44;
      pdf.y = 0;

      pdf.save();
      pdf.image(govtLogo, 44, 20, { fit: [54, 60] });
      pdf.image(pcapLogo, 108, 20, { fit: [60, 60] });
      pdf.font('Helvetica-Bold').fontSize(13).fillColor('#183d32')
        .text(title, 182, 29, { width: pageWidth - 226 });
      pdf.font('Helvetica-Bold').fontSize(8).fillColor('#65756b')
        .text('GOVERNMENT OF THE PUNJAB  |  PUNJAB CLEAN AIR PROGRAM', 182, 50, { width: pageWidth - 226 });
      pdf.font('Helvetica').fontSize(8).fillColor('#65756b')
        .text(`Generated ${generatedAt}`, 182, 65, { width: pageWidth - 226 });
      pdf.moveTo(44, 101).lineTo(pageWidth - 44, 101).lineWidth(0.8).strokeColor('#dce5dc').stroke();

      pdf.moveTo(44, pageHeight - 58).lineTo(pageWidth - 44, pageHeight - 58)
        .lineWidth(0.8).strokeColor('#dce5dc').stroke();
      pdf.image(nespakLogo, 44, pageHeight - 51, { fit: [64, 42] });
      pdf.font('Helvetica-Bold').fontSize(7).fillColor('#52645a')
        .text('NATIONAL ENGINEERING SERVICES PAKISTAN', 118, pageHeight - 42, { width: pageWidth - 220 });
      pdf.font('Helvetica').fontSize(7).fillColor('#7c8980')
        .text('PCAP Farm Machinery Monitoring', 118, pageHeight - 29, { width: pageWidth - 220 });
      pdf.font('Helvetica').fontSize(8).fillColor('#52645a')
        .text(`Page ${pageIndex - pages.start + 1} of ${pages.count}`, pageWidth - 100, pageHeight - 37, { width: 56, align: 'right' });
      pdf.restore();
      pdf.page.margins.bottom = bottomMargin;
      pdf.x = cursorX;
      pdf.y = cursorY;
    }
  };
  return { pdf, finish };
}
