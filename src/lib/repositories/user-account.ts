import { randomUUID } from "node:crypto";
import { getMongoDb } from "@/lib/mongodb";
import type { BoxSubscription, DeliveryDay } from "@/lib/pricing";

export interface UserAddress {
  readonly line1: string;
  readonly city: string;
  readonly zip: string;
}

export interface UserAccountRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string;
  readonly defaultAddress?: UserAddress;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type SubscriptionStatus = "active" | "paused" | "cancelled";

export interface BoxSubscriptionRecord {
  readonly id: string;
  readonly userEmail: string;
  readonly boxId: string;
  readonly boxName: string;
  readonly boxImage: string;
  readonly unitPriceCents: number;
  readonly householdSize: BoxSubscription["householdSize"];
  readonly boxesCount: number;
  readonly deliveryDay: DeliveryDay;
  readonly status: SubscriptionStatus;
  readonly shippingAddress: UserAddress;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserOrderSummary {
  readonly id: string;
  readonly status: string;
  readonly totalCents: number;
  readonly shippingAddressLine1?: string;
  readonly shippingCity?: string;
  readonly shippingZip?: string;
  readonly items: ReadonlyArray<{
    readonly productId: string;
    readonly productName: string;
    readonly unitPriceCents: number;
    readonly quantity: number;
    readonly lineTotalCents: number;
  }>;
  readonly createdAt: string;
}

export function boxesCountForHousehold(_householdSize: BoxSubscription["householdSize"]): number {
  // Solo se envía una caja a la semana por suscripción
  void _householdSize;
  return 1;
}

export interface CreateSubscriptionInput {
  readonly userEmail: string;
  readonly boxId: string;
  readonly boxName: string;
  readonly boxImage: string;
  readonly unitPriceCents: number;
  readonly householdSize: BoxSubscription["householdSize"];
  readonly deliveryDay: DeliveryDay;
  readonly shippingAddress: UserAddress;
}

export interface UpdateSubscriptionInput {
  readonly boxId?: string;
  readonly boxName?: string;
  readonly boxImage?: string;
  readonly unitPriceCents?: number;
  readonly householdSize?: BoxSubscription["householdSize"];
  readonly deliveryDay?: DeliveryDay;
  readonly status?: SubscriptionStatus;
  readonly shippingAddress?: UserAddress;
}

export interface UserAccountRepository {
  findUserByEmail(email: string): Promise<UserAccountRecord | null>;
  createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
    defaultAddress?: UserAddress;
  }): Promise<UserAccountRecord>;
  updateUserAddress(email: string, address: UserAddress): Promise<UserAccountRecord | null>;
  listOrdersByEmail(email: string): Promise<UserOrderSummary[]>;
  listSubscriptionsByEmail(email: string): Promise<BoxSubscriptionRecord[]>;
  createSubscription(input: CreateSubscriptionInput): Promise<BoxSubscriptionRecord>;
  updateSubscription(
    id: string,
    userEmail: string,
    patch: UpdateSubscriptionInput
  ): Promise<BoxSubscriptionRecord | null>;
  deleteSubscription(id: string, userEmail: string): Promise<BoxSubscriptionRecord | null>;
}

class InMemoryUserAccountRepository implements UserAccountRepository {
  private users = new Map<string, UserAccountRecord>();
  private subscriptions = new Map<string, BoxSubscriptionRecord>();

  async findUserByEmail(email: string): Promise<UserAccountRecord | null> {
    return this.users.get(email.toLowerCase()) ?? null;
  }

  async createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
    defaultAddress?: UserAddress;
  }): Promise<UserAccountRecord> {
    const normalized = input.email.toLowerCase();
    const now = new Date().toISOString();
    const record: UserAccountRecord = {
      id: `usr_${randomUUID().slice(0, 12)}`,
      email: normalized,
      name: input.name,
      passwordHash: input.passwordHash,
      defaultAddress: input.defaultAddress,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(normalized, record);
    return record;
  }

  async updateUserAddress(email: string, address: UserAddress): Promise<UserAccountRecord | null> {
    const existing = this.users.get(email.toLowerCase());
    if (!existing) return null;
    const updated: UserAccountRecord = {
      ...existing,
      defaultAddress: address,
      updatedAt: new Date().toISOString(),
    };
    this.users.set(existing.email, updated);
    return updated;
  }

  async listOrdersByEmail(): Promise<UserOrderSummary[]> {
    return [];
  }

  async listSubscriptionsByEmail(email: string): Promise<BoxSubscriptionRecord[]> {
    const normalized = email.toLowerCase();
    return Array.from(this.subscriptions.values())
      .filter((s) => s.userEmail === normalized)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createSubscription(input: CreateSubscriptionInput): Promise<BoxSubscriptionRecord> {
    const now = new Date().toISOString();
    const record: BoxSubscriptionRecord = {
      id: `sub_${randomUUID().slice(0, 12)}`,
      userEmail: input.userEmail.toLowerCase(),
      boxId: input.boxId,
      boxName: input.boxName,
      boxImage: input.boxImage,
      unitPriceCents: input.unitPriceCents,
      householdSize: input.householdSize,
      boxesCount: boxesCountForHousehold(input.householdSize),
      deliveryDay: input.deliveryDay,
      status: "active",
      shippingAddress: input.shippingAddress,
      createdAt: now,
      updatedAt: now,
    };
    this.subscriptions.set(record.id, record);
    return record;
  }

  async updateSubscription(
    id: string,
    userEmail: string,
    patch: UpdateSubscriptionInput
  ): Promise<BoxSubscriptionRecord | null> {
    const existing = this.subscriptions.get(id);
    if (!existing || existing.userEmail !== userEmail.toLowerCase()) return null;

    const householdSize = patch.householdSize ?? existing.householdSize;
    const updated: BoxSubscriptionRecord = {
      ...existing,
      boxId: patch.boxId ?? existing.boxId,
      boxName: patch.boxName ?? existing.boxName,
      boxImage: patch.boxImage ?? existing.boxImage,
      unitPriceCents: patch.unitPriceCents ?? existing.unitPriceCents,
      householdSize,
      boxesCount: boxesCountForHousehold(householdSize),
      deliveryDay: patch.deliveryDay ?? existing.deliveryDay,
      status: patch.status ?? existing.status,
      shippingAddress: patch.shippingAddress ?? existing.shippingAddress,
      updatedAt: new Date().toISOString(),
    };
    this.subscriptions.set(id, updated);
    return updated;
  }

  async deleteSubscription(
    id: string,
    userEmail: string
  ): Promise<BoxSubscriptionRecord | null> {
    const existing = this.subscriptions.get(id);
    if (!existing || existing.userEmail !== userEmail.toLowerCase()) return null;
    this.subscriptions.delete(id);
    return existing;
  }
}

class MongoUserAccountRepository implements UserAccountRepository {
  async findUserByEmail(email: string): Promise<UserAccountRecord | null> {
    const db = await getMongoDb();
    const doc = await db.collection("users").findOne({ email: email.toLowerCase() });
    if (!doc) return null;
    return {
      id: String(doc.id),
      email: String(doc.email),
      name: String(doc.name),
      passwordHash: String(doc.passwordHash),
      defaultAddress: doc.defaultAddress as UserAddress | undefined,
      createdAt: String(doc.createdAt),
      updatedAt: String(doc.updatedAt),
    };
  }

  async createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
    defaultAddress?: UserAddress;
  }): Promise<UserAccountRecord> {
    const db = await getMongoDb();
    const normalized = input.email.toLowerCase();
    const now = new Date().toISOString();
    const record: UserAccountRecord = {
      id: `usr_${randomUUID().slice(0, 12)}`,
      email: normalized,
      name: input.name,
      passwordHash: input.passwordHash,
      defaultAddress: input.defaultAddress,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection("users").insertOne({ ...record });
    return record;
  }

  async updateUserAddress(email: string, address: UserAddress): Promise<UserAccountRecord | null> {
    const db = await getMongoDb();
    const now = new Date().toISOString();
    const res = await db.collection("users").findOneAndUpdate(
      { email: email.toLowerCase() },
      { $set: { defaultAddress: address, updatedAt: now } },
      { returnDocument: "after" }
    );
    if (!res) return null;
    return {
      id: String(res.id),
      email: String(res.email),
      name: String(res.name),
      passwordHash: String(res.passwordHash),
      defaultAddress: res.defaultAddress as UserAddress | undefined,
      createdAt: String(res.createdAt),
      updatedAt: String(res.updatedAt),
    };
  }

  async listOrdersByEmail(email: string): Promise<UserOrderSummary[]> {
    const db = await getMongoDb();
    const docs = await db
      .collection("orders")
      .find({ customerEmail: email.toLowerCase() })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    return docs.map((d) => ({
      id: String(d.id),
      status: String(d.status),
      totalCents: Number(d.totalCents),
      shippingAddressLine1: d.shippingAddressLine1 ? String(d.shippingAddressLine1) : undefined,
      shippingCity: d.shippingCity ? String(d.shippingCity) : undefined,
      shippingZip: d.shippingZip ? String(d.shippingZip) : undefined,
      items: Array.isArray(d.items) ? d.items : [],
      createdAt: String(d.createdAt),
    }));
  }

  async listSubscriptionsByEmail(email: string): Promise<BoxSubscriptionRecord[]> {
    const db = await getMongoDb();
    const docs = await db
      .collection("subscriptions")
      .find({ userEmail: email.toLowerCase(), status: { $ne: "cancelled" } })
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map((d) => ({
      id: String(d.id),
      userEmail: String(d.userEmail),
      boxId: String(d.boxId),
      boxName: String(d.boxName),
      boxImage: String(d.boxImage),
      unitPriceCents: Number(d.unitPriceCents),
      householdSize: d.householdSize as BoxSubscription["householdSize"],
      boxesCount: Number(d.boxesCount),
      deliveryDay: d.deliveryDay as DeliveryDay,
      status: d.status as SubscriptionStatus,
      shippingAddress: d.shippingAddress as UserAddress,
      createdAt: String(d.createdAt),
      updatedAt: String(d.updatedAt),
    }));
  }

  async createSubscription(input: CreateSubscriptionInput): Promise<BoxSubscriptionRecord> {
    const db = await getMongoDb();
    const now = new Date().toISOString();
    const record: BoxSubscriptionRecord = {
      id: `sub_${randomUUID().slice(0, 12)}`,
      userEmail: input.userEmail.toLowerCase(),
      boxId: input.boxId,
      boxName: input.boxName,
      boxImage: input.boxImage,
      unitPriceCents: input.unitPriceCents,
      householdSize: input.householdSize,
      boxesCount: boxesCountForHousehold(input.householdSize),
      deliveryDay: input.deliveryDay,
      status: "active",
      shippingAddress: input.shippingAddress,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection("subscriptions").insertOne({ ...record });
    return record;
  }

  async updateSubscription(
    id: string,
    userEmail: string,
    patch: UpdateSubscriptionInput
  ): Promise<BoxSubscriptionRecord | null> {
    const db = await getMongoDb();
    const existing = await db
      .collection("subscriptions")
      .findOne({ id, userEmail: userEmail.toLowerCase() });
    if (!existing) return null;

    const householdSize =
      patch.householdSize ?? (existing.householdSize as BoxSubscription["householdSize"]);
    const updates: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      householdSize,
      boxesCount: boxesCountForHousehold(householdSize),
    };
    if (patch.boxId !== undefined) updates.boxId = patch.boxId;
    if (patch.boxName !== undefined) updates.boxName = patch.boxName;
    if (patch.boxImage !== undefined) updates.boxImage = patch.boxImage;
    if (patch.unitPriceCents !== undefined) updates.unitPriceCents = patch.unitPriceCents;
    if (patch.deliveryDay !== undefined) updates.deliveryDay = patch.deliveryDay;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.shippingAddress !== undefined) updates.shippingAddress = patch.shippingAddress;

    const res = await db.collection("subscriptions").findOneAndUpdate(
      { id, userEmail: userEmail.toLowerCase() },
      { $set: updates },
      { returnDocument: "after" }
    );
    if (!res) return null;
    return {
      id: String(res.id),
      userEmail: String(res.userEmail),
      boxId: String(res.boxId),
      boxName: String(res.boxName),
      boxImage: String(res.boxImage),
      unitPriceCents: Number(res.unitPriceCents),
      householdSize: res.householdSize as BoxSubscription["householdSize"],
      boxesCount: Number(res.boxesCount),
      deliveryDay: res.deliveryDay as DeliveryDay,
      status: res.status as SubscriptionStatus,
      shippingAddress: res.shippingAddress as UserAddress,
      createdAt: String(res.createdAt),
      updatedAt: String(res.updatedAt),
    };
  }

  async deleteSubscription(
    id: string,
    userEmail: string
  ): Promise<BoxSubscriptionRecord | null> {
    const db = await getMongoDb();
    const res = await db
      .collection("subscriptions")
      .findOneAndDelete({ id, userEmail: userEmail.toLowerCase() });
    if (!res) return null;
    return {
      id: String(res.id),
      userEmail: String(res.userEmail),
      boxId: String(res.boxId),
      boxName: String(res.boxName),
      boxImage: String(res.boxImage),
      unitPriceCents: Number(res.unitPriceCents),
      householdSize: res.householdSize as BoxSubscription["householdSize"],
      boxesCount: Number(res.boxesCount),
      deliveryDay: res.deliveryDay as DeliveryDay,
      status: res.status as SubscriptionStatus,
      shippingAddress: res.shippingAddress as UserAddress,
      createdAt: String(res.createdAt),
      updatedAt: String(res.updatedAt),
    };
  }
}

let inMemoryUserRepo: InMemoryUserAccountRepository | undefined;
let mongoUserRepo: MongoUserAccountRepository | undefined;

export function getUserAccountRepository(): UserAccountRepository {
  if (process.env.MONGODB_URI) {
    if (!mongoUserRepo) mongoUserRepo = new MongoUserAccountRepository();
    return mongoUserRepo;
  }
  if (!inMemoryUserRepo) inMemoryUserRepo = new InMemoryUserAccountRepository();
  return inMemoryUserRepo;
}
