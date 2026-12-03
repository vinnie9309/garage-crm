import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, registerShop, type RegisteredShop } from './helpers';

describe('appointments', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let vehicleId: string;
  let mechanic: { id: string; accessToken: string };
  let colleague: { id: string; accessToken: string };

  const as = (token: string) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object = {}) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
    patch: (path: string, body: object) => api(app).patch(`/api/v1${path}`).set(bearer(token)).send(body),
  });

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Calendar Garage');
    mechanic = await addStaff(app, shop, 'mechanic');
    colleague = await addStaff(app, shop, 'mechanic');
    const customer = await as(shop.accessToken).post('/customers', { name: 'Booker' }).expect(201);
    const vehicle = await as(shop.accessToken).post('/vehicles', { customerId: customer.body.id, plate: 'CA7000AB', make: 'Kia', model: 'Ceed' }).expect(201);
    vehicleId = vehicle.body.id;
  });
  afterAll(() => app.close());

  /** Books `mechanicId` on 2027-03-<day> from `from` to `to` o'clock UTC. */
  const book = (day: number, from: number, to: number, mechanicId = mechanic.id) =>
    as(shop.accessToken).post('/appointments', {
      vehicleId,
      mechanicId,
      startsAt: `2027-03-${String(day).padStart(2, '0')}T${String(from).padStart(2, '0')}:00:00Z`,
      endsAt: `2027-03-${String(day).padStart(2, '0')}T${String(to).padStart(2, '0')}:00:00Z`,
    });

  it('refuses to double-book a mechanic, but allows back-to-back slots and other mechanics', async () => {
    const first = await book(1, 8, 10).expect(201);
    expect(first.body).toMatchObject({ status: 'booked', mechanicId: mechanic.id });

    const clash = await book(1, 9, 11).expect(409);
    expect(clash.body).toEqual({ code: 'OVERLAP', message: 'This mechanic already has an appointment at that time' });
    await book(1, 7, 12).expect(409); // fully covers the first

    await book(1, 10, 11).expect(201); // starts exactly when the first ends
    await book(1, 9, 11, colleague.id).expect(201);
  });

  it('frees the slot when an appointment is cancelled', async () => {
    const appt = await book(2, 8, 10).expect(201);
    await book(2, 8, 10).expect(409);
    await as(shop.accessToken).patch(`/appointments/${appt.body.id}`, { status: 'cancelled' }).expect(200);
    await book(2, 8, 10).expect(201);
  });

  it('lets exactly one of two simultaneous bookings for the same slot through', async () => {
    const results = await Promise.all([book(3, 8, 10), book(3, 9, 11)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('checks overlaps when rescheduling', async () => {
    await book(4, 8, 10).expect(201);
    const later = await book(4, 12, 13).expect(201);
    await as(shop.accessToken).patch(`/appointments/${later.body.id}`, { startsAt: '2027-03-04T14:00:00Z' }).expect(422); // now ends before it starts
    await as(shop.accessToken)
      .patch(`/appointments/${later.body.id}`, { startsAt: '2027-03-04T09:00:00Z', endsAt: '2027-03-04T11:00:00Z' })
      .expect(409);
  });

  it('edits appointments in any status, and checks the slot when one is reopened', async () => {
    const first = await book(6, 8, 10).expect(201);
    await as(shop.accessToken).patch(`/appointments/${first.body.id}`, { status: 'done' }).expect(200);
    const moved = await as(shop.accessToken)
      .patch(`/appointments/${first.body.id}`, { startsAt: '2027-03-06T13:00:00Z', endsAt: '2027-03-06T15:00:00Z', status: 'booked' })
      .expect(200);
    expect(moved.body).toMatchObject({ status: 'booked', startsAt: '2027-03-06T13:00:00.000Z' });

    // A cancelled appointment frees its slot; reopening it while the slot is taken is refused.
    await as(shop.accessToken).patch(`/appointments/${first.body.id}`, { status: 'cancelled' }).expect(200);
    await book(6, 13, 15).expect(201);
    await as(shop.accessToken).patch(`/appointments/${first.body.id}`, { status: 'booked' }).expect(409);
  });

  it('validates times', async () => {
    await book(5, 10, 9).expect(400);
    await as(shop.accessToken)
      .post('/appointments', { vehicleId, mechanicId: mechanic.id, startsAt: '2027-03-05T06:00:00Z', endsAt: '2027-03-05T19:00:00Z' })
      .expect(400); // longer than 12 hours
    await as(shop.accessToken).get('/appointments?from=2027-01-01T00:00:00Z&to=2027-06-01T00:00:00Z').expect(400); // window > 62 days
  });

  it('lists a calendar window; mechanics see only their own and cannot book', async () => {
    await book(10, 8, 9).expect(201);
    await book(10, 8, 9, colleague.id).expect(201);
    await book(11, 8, 9).expect(201);
    const window = '/appointments?from=2027-03-10T00:00:00Z&to=2027-03-11T00:00:00Z';

    const all = await as(shop.accessToken).get(window).expect(200);
    expect(all.body.items).toHaveLength(2);
    expect(all.body.items[0].vehicle).toMatchObject({ plate: 'CA7000AB' });

    const own = await as(mechanic.accessToken).get(window).expect(200);
    expect(own.body.items.map((a: { mechanicId: string }) => a.mechanicId)).toEqual([mechanic.id]);
    const theirs = all.body.items.find((a: { mechanicId: string }) => a.mechanicId === colleague.id);
    await as(mechanic.accessToken).get(`/appointments/${theirs.id}`).expect(404);
    await as(mechanic.accessToken)
      .post('/appointments', { vehicleId, mechanicId: mechanic.id, startsAt: '2027-03-12T08:00:00Z', endsAt: '2027-03-12T09:00:00Z' })
      .expect(403);
  });

  it('only books active staff and vehicles of the same shop', async () => {
    const leaver = await addStaff(app, shop, 'mechanic');
    await as(shop.accessToken).patch(`/users/${leaver.id}`, { active: false }).expect(200);
    await book(20, 8, 9, leaver.id).expect(422);

    const other = await registerShop(app, 'Other Calendar');
    const otherMechanic = await addStaff(app, other, 'mechanic');
    await as(other.accessToken)
      .post('/appointments', { vehicleId, mechanicId: otherMechanic.id, startsAt: '2027-03-20T08:00:00Z', endsAt: '2027-03-20T09:00:00Z' })
      .expect(422);
    const mine = await book(21, 8, 9).expect(201);
    await as(other.accessToken).get(`/appointments/${mine.body.id}`).expect(404);
  });
});
