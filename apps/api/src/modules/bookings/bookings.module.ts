import { BadRequestException, Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { Db } from '../../database/db.service';
import { AuthUser, CurrentUser, REVIEWERS, Roles } from '../auth/decorators';

const BOOKING_STATUSES = ['booked', 'allocated', 'delivered', 'cancelled'] as const;
type BookingStatus = typeof BOOKING_STATUSES[number];

interface BookingInput {
  districtId: number;
  manufacturerId: number;
  farmerName: string;
  farmerCnic: string;
  machineQuantity: number;
  status: BookingStatus;
}

function validateBooking(b: BookingInput) {
  if (!b || typeof b !== 'object'
    || !Number.isInteger(Number(b.districtId)) || Number(b.districtId) < 1
    || !Number.isInteger(Number(b.manufacturerId)) || Number(b.manufacturerId) < 1
    || typeof b.farmerName !== 'string' || !b.farmerName.trim()
    || typeof b.farmerCnic !== 'string' || !b.farmerCnic.trim()
    || !Number.isInteger(Number(b.machineQuantity)) || Number(b.machineQuantity) < 1
    || typeof b.status !== 'string' || !BOOKING_STATUSES.includes(b.status)) {
    throw new BadRequestException('District, manufacturer, farmer name, CNIC, a positive machine quantity, and valid status are required');
  }
}

const BOOKING_SELECT = `
  SELECT b.id, b.district_id AS "districtId", d.name AS district,
         b.manufacturer_id AS "manufacturerId", m.name AS manufacturer,
         b.farmer_name AS "farmerName", b.farmer_cnic AS "farmerCnic",
         b.machine_quantity AS "machineQuantity", b.status,
         b.created_at AS "createdAt", b.updated_at AS "updatedAt"
    FROM machine_bookings b
    JOIN districts d ON d.id = b.district_id
    JOIN manufacturers m ON m.id = b.manufacturer_id`;

@Controller('bookings')
@Roles(...REVIEWERS)
export class BookingsController {
  constructor(private db: Db) {}

  @Get()
  list(@Query('districtId') districtId?: string) {
    const id = districtId ? Number(districtId) : undefined;
    if (districtId && (!Number.isInteger(id) || id! < 1)) {
      throw new BadRequestException('District filter must be a positive integer');
    }
    return this.db.query(
      `${BOOKING_SELECT} ${id ? 'WHERE b.district_id = $1' : ''}
       ORDER BY d.name, m.name, b.farmer_name, b.id`,
      id ? [id] : [],
    );
  }

  @Post()
  async create(@Body() b: BookingInput, @CurrentUser() user: AuthUser) {
    validateBooking(b);
    await this.verifyManufacturer(Number(b.districtId), Number(b.manufacturerId));
    const row = await this.db.one(
      `INSERT INTO machine_bookings
         (district_id, manufacturer_id, farmer_name, farmer_cnic, machine_quantity, status)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [Number(b.districtId), Number(b.manufacturerId), b.farmerName.trim(), b.farmerCnic.trim(), Number(b.machineQuantity), b.status],
    );
    if (!row) throw new BadRequestException('Unable to create booking');
    await this.db.audit(user.sub, 'create_machine_booking', 'machine_booking', String(row.id));
    return { id: row.id };
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() b: BookingInput, @CurrentUser() user: AuthUser) {
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId) || bookingId < 1) throw new BadRequestException('Invalid booking id');
    validateBooking(b);
    await this.verifyManufacturer(Number(b.districtId), Number(b.manufacturerId));
    const result = await this.db.exec(
      `UPDATE machine_bookings
          SET district_id=$2, manufacturer_id=$3, farmer_name=$4, farmer_cnic=$5,
              machine_quantity=$6, status=$7, updated_at=now()
        WHERE id=$1`,
      [bookingId, Number(b.districtId), Number(b.manufacturerId), b.farmerName.trim(), b.farmerCnic.trim(),
       Number(b.machineQuantity), b.status],
    );
    if (!result.rowCount) throw new BadRequestException('Booking not found');
    await this.db.audit(user.sub, 'update_machine_booking', 'machine_booking', id);
    return { id: bookingId };
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId) || bookingId < 1) throw new BadRequestException('Invalid booking id');
    const result = await this.db.exec('DELETE FROM machine_bookings WHERE id=$1', [bookingId]);
    if (!result.rowCount) throw new BadRequestException('Booking not found');
    await this.db.audit(user.sub, 'delete_machine_booking', 'machine_booking', id);
    return { id: bookingId };
  }

  private async verifyManufacturer(districtId: number, manufacturerId: number) {
    const manufacturer = await this.db.one(
      'SELECT id FROM manufacturers WHERE id=$1 AND district_id=$2',
      [manufacturerId, districtId],
    );
    if (!manufacturer) throw new BadRequestException('Manufacturer does not belong to the selected district');
  }
}

@Module({ controllers: [BookingsController] })
export class BookingsModule {}
