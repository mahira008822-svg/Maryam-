import { useState } from 'react';
import { Check, MapPin, Package, Pencil, Phone, Store, Truck, User } from 'lucide-react';
import type { Order } from '../types/commerce';
import {
  DELIVERY_STAGES,
  canEditOrderAddress,
  formatINR,
  getStageIndex,
  getStageMeta,
  validateDeliveryAddress,
} from '../utils/commerce';
import { updateOrderDeliveryAddress } from '../services/api';

interface DeliveryTrackerProps {
  order: Order;
  onAddressUpdated?: (updatedOrder: Order) => void;
}

export function DeliveryTracker({ order, onAddressUpdated }: DeliveryTrackerProps) {
  const [editingAddress, setEditingAddress] = useState(false);
  const [draftAddress, setDraftAddress] = useState(order.customerAddress);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  const currentIdx = getStageIndex(order.currentStage);
  const currentMeta = getStageMeta(order.currentStage);
  const reversedHistory = [...order.trackingHistory].reverse();
  const canEditAddress =
    Boolean(onAddressUpdated) && canEditOrderAddress(order.currentStage);

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setAddressError(null);
    const check = validateDeliveryAddress(draftAddress);
    if (!check.valid) {
      setAddressError(check.error || 'Invalid delivery address.');
      return;
    }
    setSavingAddress(true);
    try {
      const res = await updateOrderDeliveryAddress(
        order.id,
        order.customerMobile,
        check.trimmed!
      );
      setEditingAddress(false);
      onAddressUpdated?.(res.order);
    } catch (err) {
      setAddressError(
        err instanceof Error ? err.message : 'Unable to update delivery address.'
      );
    } finally {
      setSavingAddress(false);
    }
  }

  return (
    <article className="rounded-2xl border border-[#E6DFD3] bg-white p-5 sm:p-6">
      {/* Top Order Summary */}
      <div className="flex flex-col gap-3 border-b border-[#EAE5DC] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="font-mono font-semibold text-zinc-900">{order.id}</span>
            <span aria-hidden="true">·</span>
            <span>{order.shopName}</span>
            <span aria-hidden="true">·</span>
            <span>{order.paymentMethod}</span>
            <span aria-hidden="true">·</span>
            <span>
              {new Date(order.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              })}
            </span>
          </div>
          <h3 className="mt-1 font-display text-lg font-semibold text-zinc-900">
            {currentMeta.label} — {order.currentLocation}
          </h3>
        </div>

        <div className="text-left sm:text-right">
          <p className="font-mono text-lg font-semibold text-zinc-900 tabular-nums">
            {formatINR(order.total)}
          </p>
          <p className="text-xs text-zinc-500">
            {order.items.reduce((sum, i) => sum + i.quantity, 0)} item(s)
          </p>
        </div>
      </div>

      {/* 5-Stage Visual Delivery Stepper */}
      <div className="py-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {DELIVERY_STAGES.map((stage, idx) => {
            const completed = idx <= currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div key={stage.key} className="relative flex flex-col">
                <div className="flex items-center gap-2">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                      completed
                        ? isCurrent
                          ? 'bg-[#C2410C] text-white'
                          : 'bg-emerald-700 text-white'
                        : 'border border-[#DED7CB] bg-[#FAF8F5] text-zinc-400'
                    }`}
                  >
                    {completed ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      completed ? 'text-zinc-900' : 'text-zinc-400'
                    }`}
                  >
                    {stage.shortLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">
                  {stage.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Current Reach / Courier / Shop / Customer Details */}
      <div className="grid grid-cols-1 gap-4 border-t border-[#EAE5DC] pt-4 md:grid-cols-3">
        <div className="rounded-xl bg-[#FAF8F5] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
            <Truck className="h-3.5 w-3.5 text-[#C2410C]" />
            <span>Where Delivery Has Reached</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-zinc-900">
            {order.currentLocation}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Partner: <span className="font-medium text-zinc-900">{order.courierName}</span>
            {order.courierMobile && order.courierMobile !== '-' && (
              <>
                {' '}
                · <span className="font-mono">{order.courierMobile}</span>
              </>
            )}
          </p>
        </div>

        <div className="rounded-xl bg-[#FAF8F5] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
            <Store className="h-3.5 w-3.5 text-[#C2410C]" />
            <span>Seller Shop Details</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-zinc-900">{order.shopName}</p>
          <p className="mt-0.5 flex items-start gap-1 text-xs text-zinc-600">
            <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-zinc-400" />
            <span>{order.shopAddress}</span>
          </p>
          <p className="mt-0.5 flex items-center gap-1 font-mono text-xs text-zinc-600">
            <Phone className="h-3 w-3 shrink-0 text-zinc-400" />
            <span>{order.shopMobile}</span>
          </p>
        </div>

        <div className="rounded-xl bg-[#FAF8F5] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
              <User className="h-3.5 w-3.5 text-[#C2410C]" />
              <span>Delivery To Customer</span>
            </div>
            {canEditAddress && !editingAddress ? (
              <button
                type="button"
                onClick={() => {
                  setDraftAddress(order.customerAddress);
                  setAddressError(null);
                  setEditingAddress(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-[#F3EFE8] transition-colors"
              >
                <Pencil className="h-3 w-3 text-[#C2410C]" />
                {order.customerAddress.trim() ? 'Edit Address' : 'Add Address'}
              </button>
            ) : !canEditAddress && onAddressUpdated ? (
              <span className="text-[11px] font-medium text-zinc-500">
                {order.currentStage === 'delivered'
                  ? 'Delivered'
                  : 'Out for delivery'}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm font-semibold text-zinc-900">
            {order.customerName}
          </p>

          {editingAddress ? (
            <form onSubmit={handleSaveAddress} className="mt-2 space-y-2">
              <label
                htmlFor={`order-addr-${order.id}`}
                className="block text-[11px] font-semibold text-zinc-700"
              >
                Update Delivery Address
              </label>
              <textarea
                id={`order-addr-${order.id}`}
                rows={2}
                required
                value={draftAddress}
                onChange={(e) => setDraftAddress(e.target.value)}
                placeholder="House / Flat No., Street, Landmark, City"
                className="w-full rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
              />
              {addressError && (
                <p role="alert" className="text-[11px] font-medium text-red-700">
                  {addressError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingAddress}
                  className="rounded-lg bg-[#C2410C] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#9A3412] transition-colors disabled:opacity-60"
                >
                  {savingAddress ? 'Saving...' : 'Save Address'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddress(false);
                    setAddressError(null);
                  }}
                  className="rounded-lg border border-[#DED7CB] bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <p className="mt-0.5 flex items-start gap-1 text-xs text-zinc-600">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-zinc-400" />
              <span>{order.customerAddress || 'No delivery address added yet'}</span>
            </p>
          )}

          <p className="mt-1 flex items-center gap-1 font-mono text-xs text-zinc-600">
            <Phone className="h-3 w-3 shrink-0 text-zinc-400" />
            <span>{order.customerMobile}</span>
          </p>
        </div>
      </div>

      {/* Ordered Items + Live Timeline */}
      <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#EAE5DC] pt-4 lg:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-zinc-700 mb-2 flex items-center gap-1.5">
            <Package className="h-3.5 w-3.5 text-zinc-500" />
            Items in Parcel
          </p>
          <ul className="space-y-2">
            {order.items.map((item) => (
              <li
                key={item.productId}
                className="flex items-center gap-3 rounded-xl border border-[#EAE5DC] bg-white p-2.5"
              >
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-lg object-cover bg-[#FAF8F5]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-900">
                    {item.name}
                  </p>
                  <p className="font-mono text-xs text-zinc-500 tabular-nums">
                    Qty {item.quantity} × {formatINR(item.price)}
                  </p>
                </div>
                <p className="font-mono text-sm font-semibold text-zinc-900 tabular-nums">
                  {formatINR(item.price * item.quantity)}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-xs font-semibold text-zinc-700 mb-2">
            Live Delivery Updates
          </p>
          <ol className="space-y-2.5">
            {reversedHistory.map((entry) => {
              const stageInfo = getStageMeta(entry.stage);
              return (
                <li
                  key={entry.id}
                  className="rounded-xl border border-[#EAE5DC] bg-[#FAF8F5] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900">
                      {stageInfo.label} · {entry.location}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                      {new Date(entry.updatedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-zinc-600">{entry.note}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </article>
  );
}
