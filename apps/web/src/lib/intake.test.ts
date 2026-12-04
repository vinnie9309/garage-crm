import { describe, expect, it } from 'vitest';
import type { VehicleDetail } from '../api/types';
import { emptyIntake, intakeBody, intakeFromVehicle } from './intake';

const golf = {
  id: 'car-1',
  plate: 'CB7781KH',
  make: 'VW',
  model: 'Golf',
  customer: { id: 'cust-1', name: 'Мария Иванова', phone: '0892 171 686', email: null },
} as VehicleDetail;

describe('intakeFromVehicle', () => {
  it('fills in the car and its owner, keeping the complaint already typed', () => {
    expect(intakeFromVehicle(golf, 'Скърца')).toEqual({
      plate: 'CB7781KH', make: 'VW', model: 'Golf', ownerName: 'Мария Иванова', phone: '0892 171 686', complaint: 'Скърца',
    });
  });
});

describe('intakeBody', () => {
  const owner = { id: 'cust-1', name: 'Мария Иванова' };

  it('keeps the saved car and owner, with what was changed', () => {
    const body = intakeBody({ ...intakeFromVehicle(golf), model: 'Passat', phone: ' 0877 ' }, 184200, 'car-1', owner);
    expect(body).toEqual({
      vehicle: { id: 'car-1', plate: 'CB7781KH', make: 'VW', model: 'Passat' },
      owner: { id: 'cust-1', name: 'Мария Иванова', phone: '0877' },
      complaint: '',
      mileageInKm: 184200,
    });
  });
  it('treats another owner name as a new customer', () => {
    expect(intakeBody({ ...intakeFromVehicle(golf), ownerName: 'Петър Петров' }, '', 'car-1', owner).owner).toEqual({
      id: undefined, name: 'Петър Петров', phone: '0892 171 686',
    });
  });
  it('sends a new car and owner without ids, empty optional fields as null', () => {
    const body = intakeBody({ ...emptyIntake(), make: 'Fiat', ownerName: 'Нов' }, '', undefined, null);
    expect(body).toEqual({
      vehicle: { id: undefined, plate: null, make: 'Fiat', model: null },
      owner: { id: undefined, name: 'Нов', phone: null },
      complaint: '',
      mileageInKm: null,
    });
  });
});
