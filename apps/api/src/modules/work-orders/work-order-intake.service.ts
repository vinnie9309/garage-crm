import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user';
import { CustomersService } from '../customers/customers.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import type { IntakeInput } from './work-orders.schemas';
import { WorkOrdersService } from './work-orders.service';

/** The fields of `wanted` whose values differ from `current`. */
export function changedFields<T extends object>(current: object, wanted: T): Partial<T> {
  const was = current as Record<string, unknown>;
  return Object.fromEntries(Object.entries(wanted).filter(([key, value]) => value !== undefined && value !== was[key])) as Partial<T>;
}

const isEmpty = (o: object) => Object.keys(o).length === 0;

/**
 * Opens a work order from one form that also holds its car and owner. Runs in
 * the request's transaction, so a failure (a plate already taken, say) leaves
 * no new customer or car behind.
 */
@Injectable()
export class WorkOrderIntakeService {
  constructor(
    private readonly customers: CustomersService,
    private readonly vehicles: VehiclesService,
    private readonly workOrders: WorkOrdersService,
  ) {}

  async open({ owner, vehicle, ...order }: IntakeInput, user: AuthUser) {
    const customerId = await this.saveOwner(owner);
    const vehicleId = await this.saveVehicle(vehicle, customerId);
    return this.workOrders.create({ ...order, vehicleId }, user);
  }

  private async saveOwner({ id, ...fields }: IntakeInput['owner']) {
    if (!id) return (await this.customers.create({ type: 'person', ...fields })).id;
    const changes = changedFields(await this.customers.get(id), fields);
    if (!isEmpty(changes)) await this.customers.update(id, changes);
    return id;
  }

  /** A different owner than the car's moves the car to them. */
  private async saveVehicle({ id, ...fields }: IntakeInput['vehicle'], customerId: string) {
    const wanted = { ...fields, customerId };
    if (!id) return (await this.vehicles.create(wanted)).id;
    const changes = changedFields(await this.vehicles.get(id), wanted);
    if (!isEmpty(changes)) await this.vehicles.update(id, changes);
    return id;
  }
}
