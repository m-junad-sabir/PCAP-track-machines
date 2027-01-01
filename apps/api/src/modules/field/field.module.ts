import { Controller, Get, Module } from '@nestjs/common';
import { Db } from '../../database/db.service';
import { AuthUser, CurrentUser, REVIEWERS, Roles } from '../auth/decorators';

@Controller('field')
@Roles('field_engineer')
export class FieldController {
  constructor(private db: Db) {}

  /** Assignment progress shown on the field app home screen. */
  @Get('home')
  async home(@CurrentUser() u: AuthUser) {
    const user = await this.db.one('SELECT username, full_name FROM users WHERE id=$1', [u.sub]);
    const rows = await this.db.query(
      `SELECT d.id AS "districtId", d.name AS district, a.machine_type AS "machineType", a.total_machines AS "totalMachines",
              (SELECT count(*) FROM manufacturers m WHERE m.district_id = d.id)::int AS manufacturers,
              (SELECT count(DISTINCT i.manufacturer_id) FROM qic_inspections i
                WHERE i.engineer_id = a.user_id AND i.district_id = d.id AND i.decision = 'pass')::int AS done
         FROM assignments a JOIN districts d ON d.id = a.district_id
        WHERE a.user_id = $1 ORDER BY d.name`,
      [u.sub],
    );
    return {
      user: { username: user!.username, fullName: user!.full_name },
      assignments: rows.map((r) => ({ ...r, toBeDone: Math.max(r.manufacturers - r.done, 0) })),
    };
  }

  /** Reference data the app caches for offline use. */
  @Get('lookups')
  async lookups(@CurrentUser() u: AuthUser) {
    const districts = await this.db.query(
      `SELECT d.id, d.name, d.division, d.convener,
              COALESCE(json_agg(json_build_object('id', m.id, 'name', m.name) ORDER BY m.name)
                       FILTER (WHERE m.id IS NOT NULL), '[]') AS manufacturers
         FROM districts d
         JOIN assignments a ON a.district_id = d.id AND a.user_id = $1
         LEFT JOIN manufacturers m ON m.district_id = d.id
        GROUP BY d.id ORDER BY d.name`,
      [u.sub],
    );
    const bookings = await this.db.query(
      `SELECT b.id, b.district_id AS "districtId", b.manufacturer_id AS "manufacturerId",
              m.name AS manufacturer, b.farmer_name AS "farmerName", b.farmer_cnic AS "farmerCnic",
              b.machine_quantity AS "machineQuantity", b.status
         FROM machine_bookings b
         JOIN manufacturers m ON m.id = b.manufacturer_id
         JOIN assignments a ON a.district_id = b.district_id AND a.user_id = $1
        ORDER BY b.district_id, m.name, b.farmer_name, b.id`,
      [u.sub],
    );
    const certificateDistricts = await this.db.query('SELECT id, name FROM districts ORDER BY name');
    return {
      districts,
      bookings,
      certificateDistricts,
    };
  }
}

@Controller('meta')
export class MetaController {
  constructor(private db: Db) {}
  @Get('districts') districts() { return this.db.query('SELECT id, name FROM districts ORDER BY name'); }
  @Get('manufacturers') @Roles(...REVIEWERS)
  manufacturers() {
    return this.db.query(
      `SELECT m.id, m.name, m.district_id AS "districtId", d.name AS district
         FROM manufacturers m JOIN districts d ON d.id = m.district_id
        ORDER BY d.name, m.name`,
    );
  }
}

@Module({ controllers: [FieldController, MetaController] })
export class FieldModule {}
