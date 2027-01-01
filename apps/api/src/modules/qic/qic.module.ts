import { BadRequestException, Body, Controller, Get, Module, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as ExcelJS from 'exceljs';
import { memoryStorage } from 'multer';
import { createReadStream, existsSync, readFileSync } from 'fs';
import { basename, join } from 'path';
const createArchive = require('archiver') as (format: 'zip', options: { zlib: { level: number } }) => any;
import { AuthUser, CurrentUser, REVIEWERS, Roles } from '../auth/decorators';
import { ListQuery, QicService } from './qic.service';
import { Db } from '../../database/db.service';
import { addBrandedWorksheet, createBrandedPdf } from './report-formatting';

@Controller('qic')
export class QicController {
  constructor(private svc: QicService) {}

  // ---- field engineers ----
  @Post('sync') @Roles('field_engineer')
  sync(@CurrentUser() u: AuthUser, @Body() b: any) { return this.svc.sync(u, b?.id, b?.data); }

  @Post(':id/files') @Roles('field_engineer')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }))
  files(@CurrentUser() u: AuthUser, @Param('id') id: string, @UploadedFile() file: Express.Multer.File, @Body() b: any) {
    return this.svc.saveFile(u, id, file, b);
  }

  // ---- dashboard ----
  @Get() @Roles(...REVIEWERS) list(@Query() q: ListQuery) { return this.svc.list(q); }
  @Get(':id') @Roles(...REVIEWERS) detail(@Param('id') id: string) { return this.svc.detail(id); }
  @Patch(':id/review') @Roles(...REVIEWERS)
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) { return this.svc.review(u, id, b); }
}

@Controller('files')
export class FilesController {
  constructor(private svc: QicService) {}
  @Get(':id') @Roles(...REVIEWERS)
  async file(@Param('id') id: string, @Res() res: Response) {
    const f = await this.svc.fileInfo(id);
    res.type(f.mime ?? 'image/jpeg');
    res.sendFile(f.abs, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  }
}

@Controller('gis')
export class GisController {
  constructor(private svc: QicService) {}
  @Get('locations') @Roles(...REVIEWERS) locations() { return this.svc.locations(); }
}

@Controller('reports')
export class ReportsController {
  constructor(private svc: QicService, private db: Db) {}

  @Get('summary') @Roles(...REVIEWERS)
  async summary(
    @Query('period') period = 'month',
    @Query('kind') kind = 'qic',
  ) {
    const truncation = { weekly: 'week', monthly: 'month', quarterly: 'quarter' }[period];
    if (!truncation) throw new BadRequestException('Period must be weekly, monthly, or quarterly');
    if (!['qic', 'dic'].includes(kind)) throw new BadRequestException('Report type must be qic or dic');

    if (kind === 'qic') {
      return this.db.query(
        `SELECT to_char(date_trunc($1, i.submitted_at), 'YYYY-MM-DD') AS "periodStart",
                d.division, d.name AS district,
                count(*)::int AS records, count(*)::int AS inspected,
                count(*) FILTER (WHERE i.status = 'approved')::int AS approved,
                count(*) FILTER (WHERE i.status = 'submitted')::int AS submitted,
                count(*) FILTER (WHERE i.status = 'under_review')::int AS "underReview",
                count(*) FILTER (WHERE i.status = 'flagged')::int AS flagged,
                count(*) FILTER (WHERE i.decision = 'defer')::int AS deferred,
                coalesce(
                  string_agg(DISTINCT nullif(btrim(i.review_remarks), ''), '; ')
                    FILTER (WHERE nullif(btrim(i.review_remarks), '') IS NOT NULL),
                  ''
                ) AS reason
           FROM qic_inspections i
           JOIN districts d ON d.id = i.district_id
          GROUP BY 1, d.division, d.name
          ORDER BY 1 DESC, d.division, d.name`,
        [truncation],
      );
    }

    return this.db.query(
      `SELECT to_char(date_trunc($1, i.submitted_at), 'YYYY-MM-DD') AS "periodStart",
              coalesce(d.division, 'Unassigned') AS division,
              coalesce(d.name, 'Unassigned') AS district,
              count(*)::int AS records, count(*)::int AS inspected,
              count(*) FILTER (WHERE i.status = 'approved')::int AS approved,
              count(*) FILTER (WHERE i.status = 'submitted')::int AS submitted,
              count(*) FILTER (WHERE i.status = 'under_review')::int AS "underReview",
              count(*) FILTER (WHERE i.status = 'flagged')::int AS flagged,
              0::int AS deferred, '' AS reason
         FROM dic_inspections i
         LEFT JOIN qic_inspections q ON q.id = i.qic_inspection_id
         LEFT JOIN districts d ON d.id = q.district_id
        GROUP BY 1, d.division, d.name
        ORDER BY 1 DESC, division, district`,
      [truncation],
    );
  }

  @Get('qic.xlsx') @Roles(...REVIEWERS)
  async qic(@Query() q: ListQuery, @Res() res: Response) {
    const rows = await this.svc.list(q);
    if (rows.length > 20000) throw new BadRequestException('Too many rows; narrow the filters');
    const wb = new ExcelJS.Workbook();
    wb.creator = 'National Engineering Services Pakistan';
    wb.company = 'National Engineering Services Pakistan';
    wb.created = new Date();
    addBrandedWorksheet(wb, 'QIC inspections', 'PCAP QIC INSPECTION REPORT', [
      { header: 'Submitted', key: 'submittedAt', width: 20 }, { header: 'Engineer', key: 'engineer', width: 24 },
      { header: 'District', key: 'district', width: 14 }, { header: 'Manufacturer', key: 'manufacturer', width: 26 },
      { header: 'Intimation method', key: 'intimationMethod', width: 24 },
      { header: 'Letter / notice date', key: 'letterDate', width: 18 },
      { header: 'Meeting / inspection date', key: 'meetingDate', width: 20 },
      { header: 'Intimation manufacturer', key: 'intimationManufacturer', width: 26 },
      { header: 'Lot size', key: 'lotSize', width: 10 },
      { header: 'Eligible machines', key: 'eligibleMachines', width: 16 },
      { header: 'Ineligible machines', key: 'ineligibleMachines', width: 16 },
      { header: 'Decision', key: 'decision', width: 10 },
      { header: 'Primary QIC certificate #', key: 'certificateNo', width: 20 },
      { header: 'District QIC certificates', key: 'districtCertificates', width: 42 }, { header: 'Photos', key: 'photos', width: 12 },
      { header: 'Worksheet pages', key: 'worksheets', width: 14 }, { header: 'Status', key: 'status', width: 14 },
      { header: 'Latitude', key: 'lat', width: 12 }, { header: 'Longitude', key: 'lng', width: 12 },
      { header: 'Review remarks', key: 'reviewRemarks', width: 40 },
    ], rows.map((row) => ({
      ...row,
      intimationMethod: row.intimation?.method ?? '',
      letterDate: row.intimation?.letterDate ?? '',
      meetingDate: row.intimation?.meetingDate ?? '',
      intimationManufacturer: row.intimation?.manufacturerName ?? '',
      submittedAt: row.submittedAt ? new Date(row.submittedAt).toISOString().slice(0, 16).replace('T', ' ') : '',
    })));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="qic-report.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  }

  @Get('qic.pdf') @Roles(...REVIEWERS)
  async qicPdf(@Query() q: ListQuery, @Res() res: Response) {
    const rows = await this.svc.list(q);
    if (rows.length > 2000) throw new BadRequestException('Too many rows; narrow the filters');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="qic-report.pdf"');
    const { pdf, finish } = createBrandedPdf('PCAP QIC Survey Report');
    pdf.pipe(res);
    pdf.font('Helvetica').fontSize(9).fillColor('#52645a');
    if (!rows.length) pdf.text('No QIC inspection records matched this export.');
    for (const row of rows) {
      const submitted = row.submittedAt ? new Date(row.submittedAt).toLocaleString('en-GB') : 'Submission date unavailable';
      pdf.font('Helvetica-Bold').fontSize(10).fillColor('#183d32')
        .text(row.engineer || 'Unassigned engineer', { continued: true });
      pdf.font('Helvetica').fontSize(8).fillColor('#65756b')
        .text(`  ·  ${row.district || 'District unavailable'}  ·  ${submitted}`);
      pdf.font('Helvetica').fontSize(9).fillColor('#34483c')
        .text(`${row.manufacturer || 'Manufacturer unavailable'}  |  Lot: ${row.lotSize ?? '-'}, eligible: ${row.eligibleMachines ?? '-'}, ineligible: ${row.ineligibleMachines ?? '-'}  |  District certificates: ${row.districtCertificates ?? row.certificateNo ?? '-'}`);
      pdf.text(`Decision: ${row.decision || '-'}  |  Status: ${row.status || '-'}  |  Evidence: ${row.photos} photos (${Math.floor(row.photos / 8)} complete machine sets), ${row.worksheets} worksheet pages`);
      pdf.font('Helvetica').fontSize(8).fillColor('#65756b').text(`Record ID: ${row.id}`);
      pdf.moveDown(0.4);
      pdf.moveTo(44, pdf.y).lineTo(pdf.page.width - 44, pdf.y).lineWidth(0.5).strokeColor('#e1e8e1').stroke();
      pdf.moveDown(0.65);
    }
    finish();
    pdf.end();
  }

  @Get('qic/:id.pdf') @Roles(...REVIEWERS)
  async qicRecordPdf(@Param('id') id: string, @Res() res: Response) {
    const d = await this.svc.detail(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="qic-${id.slice(0, 8)}.pdf"`);
    const { pdf, finish } = createBrandedPdf('PCAP QIC Survey Record');
    pdf.pipe(res);
    pdf.font('Helvetica-Bold').fontSize(14).fillColor('#183d32').text('Inspection details');
    pdf.moveDown(0.55);
    const fields: [string, any][] = [
      ['Record ID', d.id], ['Engineer', d.engineer], ['District / division', `${d.district} / ${d.division}`],
      ['Manufacturer', d.manufacturer], ['Submitted', d.submittedAt],       ['Total lot offered', d.lotSize],
      ['Eligible machines', d.eligibility?.eligibleMachines ?? d.lotSize],
      ['Ineligible machines', d.eligibility?.ineligibleMachines ?? (d.lotSize == null || d.eligibility?.eligibleMachines == null
        ? 0
        : Math.max(d.lotSize - d.eligibility.eligibleMachines, 0))],
      ['Decision', d.decision], ['Status', d.status],
      ...(d.districtCertificates?.length
        ? d.districtCertificates.map((item: any) => [`QIC certificate · ${item.district}`, item.certificateNo])
        : [['QIC certificate #', d.certificateNo]]),
      ['Intimation method', d.intimation?.method ?? 'Not recorded'],
      ['Letter / notice date', d.intimation?.letterDate ?? 'Not recorded'],
      ['Meeting / inspection date', d.intimation?.meetingDate ?? 'Not recorded'],
      ['Intimation manufacturer', d.intimation?.manufacturerName ?? d.manufacturer],
      ['GPS', d.lat != null ? `${d.lat}, ${d.lng}` : 'Not recorded'],
      ['Photos', `${d.attachments.filter((a: any) => a.kind === 'photo').length} (${Math.floor(d.attachments.filter((a: any) => a.kind === 'photo').length / 8)} complete machine sets)`],
      ['Worksheet pages', d.attachments.filter((a: any) => a.kind === 'worksheet').length],
      ['Review remarks', d.reviewRemarks ?? 'None'],
    ];
    const labelX = pdf.page.margins.left;
    const valueX = labelX + 138;
    const valueWidth = pdf.page.width - pdf.page.margins.right - valueX;
    fields.forEach(([key, rawValue]) => {
      const value = String(rawValue ?? '-');
      pdf.font('Helvetica').fontSize(9);
      const rowHeight = Math.max(17, pdf.heightOfString(value, { width: valueWidth }) + 6);
      if (pdf.y + rowHeight > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
      const rowY = pdf.y;
      pdf.font('Helvetica-Bold').fontSize(9).fillColor('#52645a').text(key, labelX, rowY, { width: 128 });
      pdf.font('Helvetica').fontSize(9).fillColor('#273a30').text(value, valueX, rowY, { width: valueWidth });
      pdf.y = rowY + rowHeight;
    });
    pdf.moveDown(0.7).font('Helvetica-Bold').fontSize(14).fillColor('#183d32').text('Survey evidence');
    pdf.moveDown(0.35);
    for (const a of d.attachments as any[]) {
      const abs = join(process.env.UPLOAD_DIR!, a.filePath);
      const isImage = String(a.mime ?? '').startsWith('image/');
      if (!existsSync(abs)) {
        pdf.moveDown().fontSize(10).text(`${a.kind} ${a.slot}: File not available on server`);
        continue;
      }
      if (!isImage) {
        pdf.moveDown().fontSize(10).text(`${a.kind} ${a.slot}: PDF worksheet stored separately. Download the attachment ZIP to open the original PDF.`);
        continue;
      }
      try {
        pdf.addPage();
        const label = a.kind === 'photo'
          ? `Machine ${Math.floor((a.slot - 1) / 8) + 1} · inspection photo ${((a.slot - 1) % 8) + 1}`
          : a.kind === 'certificate'
            ? 'Uploaded QIC certificate image'
            : `Technical worksheet page ${a.slot}`;
        pdf.fontSize(12).text(label, { continued: false });
        if (a.kind === 'photo' && a.lat != null && a.lng != null) {
          pdf.fontSize(9).text(`Firm location from Step 1: ${a.lat}, ${a.lng}`);
        }
        pdf.image(readFileSync(abs), { fit: [500, 620], align: 'center', valign: 'center' });
      } catch {
        pdf.moveDown().fontSize(10).text(`${a.kind} ${a.slot}: Image could not be rendered`);
      }
    }
    finish();
    pdf.end();
  }

  @Get('qic-files.zip') @Roles(...REVIEWERS)
  async qicFiles(@Query() q: ListQuery, @Res() res: Response) {
    const rows = await this.svc.list(q);
    if (rows.length > 2000) throw new BadRequestException('Too many rows; narrow the filters');
    const files = (await Promise.all(rows.map((row: any) => this.svc.attachmentFiles(row.id))))
      .flat();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="qic-survey-files.zip"');
    const archive = createArchive('zip', { zlib: { level: 9 } });
    archive.on('error', (error: Error) => { if (!res.headersSent) res.status(500).end(error.message); });
    archive.pipe(res);
    files.forEach((file: any) => {
      const abs = join(process.env.UPLOAD_DIR!, file.filePath);
      if (existsSync(abs)) {
        const folder = file.kind === 'worksheet' ? 'worksheets' : file.kind === 'certificate' ? 'certificates' : 'photos';
        const ext = basename(file.filePath);
        archive.append(createReadStream(abs), { name: `${file.inspectionId}/${folder}/${ext}` });
      }
    });
    await archive.finalize();
  }

  @Get('qic/:id/files.zip') @Roles(...REVIEWERS)
  async qicRecordFiles(@Param('id') id: string, @Res() res: Response) {
    const files = await this.svc.attachmentFiles(id);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="qic-${id.slice(0, 8)}-files.zip"`);
    const archive = createArchive('zip', { zlib: { level: 9 } });
    archive.pipe(res);
    files.forEach((file: any) => {
      const abs = join(process.env.UPLOAD_DIR!, file.filePath);
      if (existsSync(abs)) {
        const folder = file.kind === 'worksheet' ? 'worksheets' : file.kind === 'certificate' ? 'certificates' : 'photos';
        archive.append(createReadStream(abs), { name: `${folder}/${basename(file.filePath)}` });
      }
    });
    await archive.finalize();
  }
}

@Controller('dic')
@Roles(...REVIEWERS)
export class DicController {
  constructor(private db: Db) {}

  @Get()
  async list() {
    return this.db.query(
      `SELECT d.id, d.qic_inspection_id AS "qicInspectionId", d.status,
              d.submitted_at AS "submittedAt",
              u.full_name AS engineer,
              COALESCE(q.district_id, NULL)::text AS "districtId"
         FROM dic_inspections d
         JOIN users u ON u.id = d.engineer_id
         LEFT JOIN qic_inspections q ON q.id = d.qic_inspection_id
         ORDER BY d.submitted_at DESC`,
    );
  }

  @Get('/reports/dic.xlsx')
  async excel(@Res() res: Response) {
    const rows = await this.list();
    const wb = new ExcelJS.Workbook();
    wb.creator = 'National Engineering Services Pakistan';
    wb.company = 'National Engineering Services Pakistan';
    wb.created = new Date();
    addBrandedWorksheet(wb, 'DIC inspections', 'PCAP DIC INSPECTION REPORT', [
      { header: 'Record ID', key: 'id', width: 38 },
      { header: 'Linked QIC', key: 'qicInspectionId', width: 38 },
      { header: 'Engineer', key: 'engineer', width: 24 },
      { header: 'District ID', key: 'districtId', width: 12 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Submitted', key: 'submittedAt', width: 20 },
    ], rows.map((row: any) => ({
      ...row,
      submittedAt: row.submittedAt ? new Date(row.submittedAt).toISOString().slice(0, 16).replace('T', ' ') : '',
    })));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="dic-report.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  }

  @Get('/reports/dic.pdf')
  async pdf(@Res() res: Response) {
    const rows = await this.list();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="dic-report.pdf"');
    const { pdf, finish } = createBrandedPdf('PCAP DIC Survey Report');
    pdf.pipe(res);
    pdf.font('Helvetica').fontSize(9).fillColor('#52645a');
    if (!rows.length) pdf.text('No DIC inspection records are available for this export.');
    rows.forEach((row: any) => {
      const submitted = row.submittedAt ? new Date(row.submittedAt).toLocaleString('en-GB') : 'Submission date unavailable';
      pdf.font('Helvetica-Bold').fontSize(10).fillColor('#183d32')
        .text(row.engineer || 'Unassigned engineer', { continued: true });
      pdf.font('Helvetica').fontSize(8).fillColor('#65756b')
        .text(`  ·  ${submitted}`);
      pdf.font('Helvetica').fontSize(9).fillColor('#34483c')
        .text(`Status: ${row.status || '-'}  |  District ID: ${row.districtId ?? '-'}`);
      pdf.font('Helvetica').fontSize(8).fillColor('#65756b')
        .text(`DIC record: ${row.id}  |  Linked QIC: ${row.qicInspectionId ?? '-'}`);
      pdf.moveDown(0.4);
      pdf.moveTo(44, pdf.y).lineTo(pdf.page.width - 44, pdf.y).lineWidth(0.5).strokeColor('#e1e8e1').stroke();
      pdf.moveDown(0.65);
    });
    finish();
    pdf.end();
  }

  @Get('/reports/dic-files.zip')
  async files(@Res() res: Response) {
    const rows = await this.db.query(
      `SELECT a.inspection_id AS "inspectionId", a.kind, a.file_path AS "filePath"
         FROM dic_attachments a ORDER BY a.inspection_id, a.kind, a.slot`,
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="dic-survey-files.zip"');
    const archive = createArchive('zip', { zlib: { level: 9 } });
    archive.pipe(res);
    rows.forEach((file: any) => {
      const abs = join(process.env.UPLOAD_DIR!, file.filePath);
      if (existsSync(abs)) {
        const folder = file.kind === 'worksheet' ? 'worksheets' : 'photos';
        archive.append(createReadStream(abs), { name: `${file.inspectionId}/${folder}/${basename(file.filePath)}` });
      }
    });
    await archive.finalize();
  }
}

@Module({
  controllers: [QicController, FilesController, GisController, ReportsController, DicController],
  providers: [QicService],
})
export class QicModule {}
