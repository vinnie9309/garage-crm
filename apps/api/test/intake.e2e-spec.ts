import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, registerShop, type RegisteredShop } from './helpers';

describe('opening a work order with its car and owner (intake)', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let seq = 0;
  /** A plate no other test uses, e.g. CA1001KX. */
  const newPlate = () => `CA${1000 + ++seq}KX`;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Intake shop');
  });
  afterAll(() => app.close());

  const as = (token = shop.accessToken) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
  });
  const customersNamed = async (name: string) => (await as().get(`/customers?q=${encodeURIComponent(name)}`).expect(200)).body.items as { id: string; name: string; phone: string | null }[];

  async function savedCar(name: string) {
    const customer = (await as().post('/customers', { name, phone: '0888 000 000' }).expect(201)).body;
    const vehicle = (await as().post('/vehicles', { customerId: customer.id, plate: newPlate(), make: 'VW', model: 'Golf' }).expect(201)).body;
    return { customer, vehicle };
  }

  it('opens an order for a new car and a new owner in one go', async () => {
    const plate = newPlate();
    const res = await as()
      .post('/work-orders/intake', {
        owner: { name: 'Нов Клиент', phone: '0899 111 222' },
        vehicle: { plate: plate.toLowerCase(), make: 'Toyota', model: 'Yaris' },
        complaint: 'Не пали',
        mileageInKm: 120_000,
      })
      .expect(201);
    expect(res.body).toMatchObject({ status: 'draft', complaint: 'Не пали', mileageInKm: 120_000 });

    const vehicle = (await as().get(`/vehicles/${res.body.vehicleId}`).expect(200)).body;
    expect(vehicle).toMatchObject({ plate, make: 'Toyota', model: 'Yaris', customer: { name: 'Нов Клиент', phone: '0899 111 222' } });
  });

  it('saves changes to a saved car and its owner, without adding records', async () => {
    const { customer, vehicle } = await savedCar('Мария Промени');
    await as()
      .post('/work-orders/intake', {
        owner: { id: customer.id, name: 'Мария Промени', phone: '0877 333 444' },
        vehicle: { id: vehicle.id, plate: vehicle.plate, make: 'VW', model: 'Passat' },
      })
      .expect(201);

    expect((await as().get(`/vehicles/${vehicle.id}`).expect(200)).body).toMatchObject({ model: 'Passat', customer: { id: customer.id, phone: '0877 333 444' } });
    expect(await customersNamed('Мария Промени')).toHaveLength(1);
  });

  it('moves a saved car to a new owner, leaving the old one as it was', async () => {
    const { customer, vehicle } = await savedCar('Стар Собственик');
    await as()
      .post('/work-orders/intake', {
        owner: { name: 'Нов Собственик', phone: null },
        vehicle: { id: vehicle.id, plate: vehicle.plate, make: 'VW', model: 'Golf' },
      })
      .expect(201);

    const moved = (await as().get(`/vehicles/${vehicle.id}`).expect(200)).body;
    expect(moved.customer).toMatchObject({ name: 'Нов Собственик' });
    expect((await as().get(`/customers/${customer.id}`).expect(200)).body).toMatchObject({ name: 'Стар Собственик', phone: '0888 000 000', vehicles: [] });
  });

  it('adds nothing when a step fails: a new car with a plate already taken', async () => {
    const { vehicle } = await savedCar('Първи Собственик');
    await as()
      .post('/work-orders/intake', {
        owner: { name: 'Двойник Номер', phone: null },
        vehicle: { plate: vehicle.plate, make: 'Opel', model: 'Astra' },
      })
      .expect(409);
    expect(await customersNamed('Двойник Номер')).toEqual([]);
  });

  it('is for owners and advisors only', async () => {
    const mechanic = await addStaff(app, shop, 'mechanic');
    await as(mechanic.accessToken)
      .post('/work-orders/intake', { owner: { name: 'Някой' }, vehicle: { make: 'Fiat' } })
      .expect(403);
  });
});
