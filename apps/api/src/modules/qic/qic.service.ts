import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { Db } from '../../database/db.service';
import { AuthUser } from '../auth/decorators';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['under_review', 'approved', 'flagged'];

export interface ListQuery { status?: string; districtId?: string; engineerId?: string; from?: string; to?: string; q?: string }

@Injectable()
export class QicService {
  constructor(private db: Db) {}

  /** Idempotent upload of one inspection (the phone retries until it succeeds). */
  async sync(user: AuthUser, id: string, d: any) {
    if (!UUID.test(id ?? '') || !d) throw new BadRequestException('Invalid inspection');
    const districtId = Number(d.districtId), manufacturerId = Number(d.manufacturerId);
    const decision = d.signoff?.decision;
    const lotSize = d.lotSize == null ? null : Number(d.lotSize);
    const eligibility = d.eligibility && typeof d.eligibility === 'object' ? { ...d.eligibility } : {};
    const eligibleMachines = eligibility.eligibleMachines == null
      ? lotSize
      : Number(eligibility.eligibleMachines);
    const ineligibleMachines = eligibility.ineligibleMachines == null
      ? lotSize !== null && eligibleMachines !== null ? lotSize - eligibleMachines : null
      : Number(eligibility.ineligibleMachines);
    if (!districtId || !manufacturerId) throw new BadRequestException('District and manufacturer are required');
    if (!['pass', 'defer'].includes(decision)) throw new BadRequestException('Committee decision is required');
    if (lotSize !== null && (!Number.isInteger(lotSize) || lotSize < 1)) {
      throw new BadRequestException('Lot size must be a positive whole number');
    }
    if (eligibleMachines !== null
      && (!Number.isInteger(eligibleMachines) || eligibleMachines < 0 || lotSize === null || eligibleMachines > lotSize)) {
      throw new BadRequestException('Eligible machine count must be between zero and the lot size');
    }
    if (ineligibleMachines !== null
      && (!Number.isInteger(ineligibleMachines) || ineligibleMachines < 0 || lotSize === null || ineligibleMachines > lotSize)) {
      throw new BadRequestException('Ineligible machine count must be between zero and the lot size');
    }
    if (lotSize !== null && eligibleMachines !== null && ineligibleMachines !== null
      && eligibleMachines + ineligibleMachines !== lotSize) {
      throw new BadRequestException('Eligible and ineligible machine counts must add up to the lot size');
    }

    const intimation = d.intimation ?? {};
    if (!String(intimation.method ?? '').trim()) throw new BadRequestException('Intimation method is required');
    if (!String(intimation.letterDate ?? '').trim() || !String(intimation.meetingDate ?? '').trim()) {
      throw new BadRequestException('Letter date and meeting date are required');
    }
    const letterDate = new Date(`${intimation.letterDate}T00:00:00Z`);
    const meetingDate = new Date(`${intimation.meetingDate}T00:00:00Z`);
    if (Number.isNaN(letterDate.getTime()) || Number.isNaN(meetingDate.getTime())) {
      throw new BadRequestException('Invalid intimation date');
    }
    if (meetingDate.getTime() < letterDate.getTime()) {
      throw new BadRequestException('Meeting date cannot be before the letter date');
    }
    if (!String(intimation.manufacturerName ?? '').trim()) throw new BadRequestException('Manufacturer is required in the intimation');
    if (!intimation.proofSent) throw new BadRequestException('Proof that the notice was sent to PM/TL is required');

    const assigned = await this.db.one('SELECT 1 FROM assignments WHERE user_id=$1 AND district_id=$2', [user.sub, districtId]);
    if (!assigned) throw new ForbiddenException('District is not assigned to this engineer');
    const firm = await this.db.one('SELECT 1 FROM manufacturers WHERE id=$1 AND district_id=$2', [manufacturerId, districtId]);
    if (!firm) throw new BadRequestException('Manufacturer does not belong to the district');

    let signoff = d.signoff ?? {};
    let certificateNo = String(signoff.certificateNo ?? '').trim();
    if (decision === 'pass') {
      if (lotSize === null || eligibleMachines === null || eligibleMachines < 1) {
        throw new BadRequestException('At least one eligible machine and a valid lot size are required to pass');
      }
      if (!(eligibility.uidPlate && eligibility.punchedCode && eligibility.tracker)) {
        throw new BadRequestException('Eligibility checks are required for machines counted as eligible');
      }
      const entries: { districtId?: number; certificateNo?: string }[] = Array.isArray(signoff.districtCertificates) && signoff.districtCertificates.length
        ? signoff.districtCertificates
        : [{ districtId, certificateNo }];
      const districtCertificates = entries.map((entry: any) => ({
        districtId: Number(entry?.districtId),
        certificateNo: String(entry?.certificateNo ?? '').trim(),
      }));
      if (districtCertificates.some((entry) => !Number.isInteger(entry.districtId) || entry.districtId < 1 || !entry.certificateNo)) {
        throw new BadRequestException('Each QIC certificate requires a district and certificate number');
      }
      const districtIds = districtCertificates.map((entry) => entry.districtId);
      if (new Set(districtIds).size !== districtIds.length) {
        throw new BadRequestException('Enter only one QIC certificate number for each district');
      }
      const validDistricts = await this.db.query<{ id: number }>(
        'SELECT id FROM districts WHERE id = ANY($1::int[])',
        [districtIds],
      );
      if (validDistricts.length !== districtIds.length) {
        throw new BadRequestException('One or more selected certificate districts do not exist');
      }
      certificateNo = districtCertificates[0].certificateNo;
      signoff = { ...signoff, certificateNo, districtCertificates };
    }
    const eligibilityData = eligibleMachines === null
      ? eligibility
      : { ...eligibility, eligibleMachines, ineligibleMachines };

    const hasLoc = d.firmLat != null && d.firmLng != null;
    await this.db.query(
      `INSERT INTO qic_inspections
         (id, engineer_id, district_id, manufacturer_id, lot_size, firm_location, intimation, eligibility,
          certificate_id, cert_check, decision, qic_certificate_no, signoff, client_created_at)
       VALUES ($1,$2,$3,$4,$5, CASE WHEN $6::boolean THEN ST_SetSRID(ST_MakePoint($7::float8,$8::float8),4326) END,
               $9::jsonb,$10::jsonb,$11,$12::jsonb,$13,$14,$15::jsonb,$16)
       ON CONFLICT (id) DO UPDATE SET
         lot_size = EXCLUDED.lot_size, firm_location = EXCLUDED.firm_location, intimation = EXCLUDED.intimation,
         eligibility = EXCLUDED.eligibility, certificate_id = EXCLUDED.certificate_id, cert_check = EXCLUDED.cert_check,
         decision = EXCLUDED.decision, qic_certificate_no = EXCLUDED.qic_certificate_no, signoff = EXCLUDED.signoff
       WHERE qic_inspections.engineer_id = EXCLUDED.engineer_id AND qic_inspections.status = 'submitted'`,
      [
        id, user.sub, districtId, manufacturerId, lotSize, hasLoc, d.firmLng ?? null, d.firmLat ?? null,
        JSON.stringify(d.intimation ?? {}), JSON.stringify(eligibilityData), d.certificateId ?? null,
        JSON.stringify(d.certCheck ?? {}), decision, decision === 'pass' ? certificateNo : null, JSON.stringify(signoff),
        d.createdAt ?? null,
      ],
    );
    await this.db.audit(user.sub, 'qic.sync', 'qic', id, { decision });
    return { ok: true, id };
  }

  async saveFile(user: AuthUser, id: string, file: Express.Multer.File, b: any) {
    if (!UUID.test(id)) throw new BadRequestException('Invalid inspection');
    const allowedWorksheet = b.kind === 'worksheet' && file?.mimetype === 'application/pdf';
    const allowedCertificate = b.kind === 'certificate' && file?.mimetype?.startsWith('image/');
    if (!file?.mimetype?.startsWith('image/') && !allowedWorksheet) {
      throw new BadRequestException('An image or PDF worksheet is required');
    }
    const kind = b.kind, slot = Number(b.slot);
    if (!['photo', 'worksheet', 'certificate'].includes(kind)) throw new BadRequestException('Invalid kind');
    if (kind === 'certificate' && !allowedCertificate) throw new BadRequestException('A QIC certificate image is required');
    const maxSlot = kind === 'worksheet' ? 30 : 2147483647;
    if (!Number.isInteger(slot) || !(slot >= 1 && slot <= maxSlot)) throw new BadRequestException('Invalid slot');
    const owner = await this.db.one(
      `SELECT engineer_id, ST_Y(firm_location) AS "firmLat", ST_X(firm_location) AS "firmLng"
         FROM qic_inspections WHERE id=$1`,
      [id],
    );
    if (!owner) throw new NotFoundException('Upload the inspection record first');
    if (owner.engineer_id !== user.sub) throw new ForbiddenException();

    const ext = file.mimetype === 'application/pdf' ? 'pdf' : file.mimetype === 'image/png' ? 'png' : 'jpg';
    const rel = `qic/${id}/${kind}-${slot}.${ext}`;
    await mkdir(join(process.env.UPLOAD_DIR!, 'qic', id), { recursive: true });
    await writeFile(join(process.env.UPLOAD_DIR!, rel), file.buffer);

    const lat = kind === 'photo' ? owner.firmLat : parseFloat(b.lat);
    const lng = kind === 'photo' ? owner.firmLng : parseFloat(b.lng);
    const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);
    await this.db.query(
      `INSERT INTO attachments (inspection_id, kind, slot, file_path, mime, location, captured_at)
       VALUES ($1,$2,$3,$4,$5, CASE WHEN $6::boolean THEN ST_SetSRID(ST_MakePoint($7::float8,$8::float8),4326) END, $9)
       ON CONFLICT (inspection_id, kind, slot) DO UPDATE
         SET file_path = EXCLUDED.file_path, mime = EXCLUDED.mime, location = EXCLUDED.location, captured_at = EXCLUDED.captured_at`,
      [id, kind, slot, rel, file.mimetype, hasLoc, hasLoc ? lng : null, hasLoc ? lat : null, b.capturedAt || null],
    );
    return { ok: true };
  }

  list(q: ListQuery) {
    const where: string[] = [];
    const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
    if (q.status) add('i.status = ?', q.status);
    if (q.districtId) add('i.district_id = ?', Number(q.districtId));
    if (q.engineerId) add('i.engineer_id = ?', q.engineerId);
    if (q.from) add('i.submitted_at >= ?', q.from);
    if (q.to) add("i.submitted_at < (?::date + 1)", q.to);
    if (q.q) {
      p.push(`%${q.q}%`);
      const n = p.length;
      where.push(`(u.full_name ILIKE $${n} OR m.name ILIKE $${n} OR i.qic_certificate_no ILIKE $${n}
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(COALESCE(i.signoff->'districtCertificates', '[]'::jsonb)) AS cert(value)
          WHERE cert.value->>'certificateNo' ILIKE $${n}
        ))`);
    }
    const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
    return this.db.query(
      `SELECT i.id, i.status, i.decision, i.lot_size AS "lotSize",
              COALESCE(NULLIF(i.eligibility->>'eligibleMachines', '')::int, i.lot_size) AS "eligibleMachines",
              CASE WHEN i.lot_size IS NULL THEN NULL
                   ELSE COALESCE(NULLIF(i.eligibility->>'ineligibleMachines', '')::int,
                     GREATEST(i.lot_size - COALESCE(NULLIF(i.eligibility->>'eligibleMachines', '')::int, i.lot_size), 0))
              END AS "ineligibleMachines",
              i.qic_certificate_no AS "certificateNo",
              COALESCE((
                SELECT string_agg(district.name || ': ' || (cert.value->>'certificateNo'), '; ' ORDER BY district.name)
                  FROM jsonb_array_elements(COALESCE(i.signoff->'districtCertificates', '[]'::jsonb)) AS cert(value)
                  JOIN districts district ON district.id = (cert.value->>'districtId')::int
              ), i.qic_certificate_no) AS "districtCertificates",
              i.submitted_at AS "submittedAt", i.review_remarks AS "reviewRemarks", i.intimation,
              u.full_name AS engineer, d.name AS district, m.name AS manufacturer,
              ST_Y(i.firm_location) AS lat, ST_X(i.firm_location) AS lng,
              (SELECT count(*) FROM attachments a WHERE a.inspection_id = i.id AND a.kind = 'photo')::int AS photos,
              (SELECT count(*) FROM attachments a WHERE a.inspection_id = i.id AND a.kind = 'worksheet')::int AS worksheets
         FROM qic_inspections i
         JOIN users u ON u.id = i.engineer_id
         JOIN districts d ON d.id = i.district_id
         JOIN manufacturers m ON m.id = i.manufacturer_id
         ${sqlWhere}
        ORDER BY i.submitted_at DESC LIMIT 2000`,
      p,
    );
  }

  async detail(id: string) {
    if (!UUID.test(id)) throw new NotFoundException();
    const row = await this.db.one(
      `SELECT i.id, i.status, i.decision, i.lot_size AS "lotSize", i.intimation, i.eligibility, i.cert_check AS "certCheck",
              i.signoff, i.qic_certificate_no AS "certificateNo", i.review_remarks AS "reviewRemarks",
              i.submitted_at AS "submittedAt", i.reviewed_at AS "reviewedAt",
              u.full_name AS engineer, d.name AS district, d.division, m.name AS manufacturer,
              ST_Y(i.firm_location) AS lat, ST_X(i.firm_location) AS lng,
              CASE WHEN d.geom IS NULL OR i.firm_location IS NULL THEN NULL ELSE ST_Contains(d.geom, i.firm_location) END AS "insideDistrict",
              to_jsonb(c) - 'district_id' AS certificate
         FROM qic_inspections i
         JOIN users u ON u.id = i.engineer_id
         JOIN districts d ON d.id = i.district_id
         JOIN manufacturers m ON m.id = i.manufacturer_id
         LEFT JOIN certificates c ON c.id = i.certificate_id
        WHERE i.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException();
    const districtCertificates = await this.db.query(
      `SELECT district.id AS "districtId", district.name AS district,
              cert.value->>'certificateNo' AS "certificateNo"
         FROM jsonb_array_elements(
           COALESCE($1::jsonb, '[]'::jsonb)
         ) AS cert(value)
         JOIN districts district ON district.id = (cert.value->>'districtId')::int
        ORDER BY district.name`,
      [JSON.stringify(row.signoff?.districtCertificates ?? [])],
    );
    const attachments = await this.db.query(
      `SELECT id, kind, slot, file_path AS "filePath", mime,
              captured_at AS "capturedAt", ST_Y(location) AS lat, ST_X(location) AS lng
         FROM attachments WHERE inspection_id = $1 ORDER BY kind, slot`,
      [id],
    );
    return { ...row, districtCertificates, attachments };
  }

  async review(user: AuthUser, id: string, b: { status?: string; remarks?: string }) {
    if (!STATUSES.includes(b?.status ?? '')) throw new BadRequestException('Invalid status');
    if (b.status === 'flagged' && !b.remarks?.trim()) throw new BadRequestException('Remarks are required when flagging');
    const r = await this.db.one(
      `UPDATE qic_inspections SET status=$2, review_remarks=$3, reviewed_by=$4, reviewed_at=now() WHERE id=$1 RETURNING id`,
      [id, b.status, b.remarks ?? null, user.sub],
    );
    if (!r) throw new NotFoundException();
    await this.db.audit(user.sub, 'qic.review', 'qic', id, { status: b.status, remarks: b.remarks });
    return { ok: true };
  }

  async fileInfo(id: string) {
    if (!UUID.test(id)) throw new NotFoundException();
    const a = await this.db.one('SELECT file_path, mime FROM attachments WHERE id=$1', [id]);
    if (!a) throw new NotFoundException();
    return { abs: join(process.env.UPLOAD_DIR!, a.file_path), mime: a.mime as string };
  }

  async attachmentFiles(inspectionId?: string) {
    const ids = inspectionId ? [inspectionId] : null;
    const rows = ids
      ? await this.db.query(
          `SELECT a.id, a.inspection_id AS "inspectionId", a.kind, a.slot, a.file_path AS "filePath", a.mime
             FROM attachments a WHERE a.inspection_id = $1 ORDER BY a.kind, a.slot`,
          ids,
        )
      : await this.db.query(
          `SELECT a.id, a.inspection_id AS "inspectionId", a.kind, a.slot, a.file_path AS "filePath", a.mime
             FROM attachments a ORDER BY a.inspection_id, a.kind, a.slot`,
        );
    return rows;
  }

  /** Firm locations as GeoJSON for the Map View. */
  async locations() {
    const rows = await this.db.query(
      `SELECT i.id, i.decision, i.status, i.lot_size AS "lotSize", d.name AS district, m.name AS manufacturer,
              u.full_name AS engineer, ST_X(i.firm_location) AS lng, ST_Y(i.firm_location) AS lat,
              CASE WHEN d.geom IS NULL THEN NULL ELSE ST_Contains(d.geom, i.firm_location) END AS "insideDistrict"
         FROM qic_inspections i
         JOIN users u ON u.id = i.engineer_id JOIN districts d ON d.id = i.district_id
         JOIN manufacturers m ON m.id = i.manufacturer_id
        WHERE i.firm_location IS NOT NULL`,
    );
    return {
      type: 'FeatureCollection',
      features: rows.map(({ lat, lng, ...props }) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { kind: 'QIC', ...props },
      })),
    };
  }
}
