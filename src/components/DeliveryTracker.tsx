import { useEffect, useRef, useState } from 'react';
import {
  Check,
  MapPin,
  Mic,
  MicOff,
  Package,
  Pencil,
  Phone,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import type { Order, Product } from '../types/commerce';
import {
  CANCEL_ORDER_REASONS,
  DELIVERY_STAGES,
  canCancelOrder,
  canEditOrderAddress,
  formatBookingDateTime,
  formatINR,
  getStageIndex,
  getStageMeta,
  mergeSpokenCancellationReason,
  parseDeliveryAddress,
  resolveOrderItemPackingInfo,
  validateCancelOrderInput,
  validateStructuredDeliveryAddress,
} from '../utils/commerce';
import { cancelCustomerOrder, updateOrderDeliveryAddress } from '../services/api';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface DeliveryTrackerProps {
  order: Order;
  products?: Product[];
  onAddressUpdated?: (updatedOrder: Order) => void;
  onOrderCancelled?: (updatedOrder: Order) => void;
}

export function DeliveryTracker({
  order,
  products = [],
  onAddressUpdated,
  onOrderCancelled,
}: DeliveryTrackerProps) {
  const parsedAddr = parseDeliveryAddress(order.customerAddress);
  const [editingAddress, setEditingAddress] = useState(false);
  const [draftFullAddress, setDraftFullAddress] = useState(parsedAddr.fullAddress);
  const [draftNearby, setDraftNearby] = useState(parsedAddr.nearbyLandmark);
  const [draftPinCode, setDraftPinCode] = useState(parsedAddr.pinCode);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [itemImgFallbackStep, setItemImgFallbackStep] = useState<
    Record<string, 'fallback' | 'broken'>
  >({});

  // Customer order cancellation state (presets + type + voice input)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [listeningVoice, setListeningVoice] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const isCancelled = order.currentStage === 'cancelled';
  const currentIdx = getStageIndex(order.currentStage);
  const currentMeta = getStageMeta(order.currentStage);
  const reversedHistory = [...order.trackingHistory].reverse();
  const canEditAddress =
    Boolean(onAddressUpdated) && canEditOrderAddress(order.currentStage);
  const canCancel =
    Boolean(onOrderCancelled) && canCancelOrder(order.currentStage);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore speech recognition stop errors on unmount
      }
      recognitionRef.current = null;
    };
  }, []);

  function stopVoiceRecognition() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
    setListeningVoice(false);
  }

  function handleToggleVoiceInput() {
    if (listeningVoice) {
      stopVoiceRecognition();
      return;
    }

    setVoiceNote(null);
    setCancelError(null);

    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechRecognitionCtor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceNote(
        'Voice mic is not available in this browser — pick a quick reason above or type your reason below.'
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) parts.push(item);
        }
        const spokenText = parts.join(' ').trim();
        if (spokenText) {
          setCancelReason((prev) => mergeSpokenCancellationReason(prev, spokenText));
          setVoiceNote(`Heard: "${spokenText}"`);
          setCancelError(null);
        }
      };

      recognition.onerror = (event) => {
        setListeningVoice(false);
        recognitionRef.current = null;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceNote(
            'Microphone permission denied — you can pick a quick reason or type your reason below.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceNote('No speech detected. Tap Speak Reason to try again or type below.');
        } else {
          setVoiceNote('Could not capture voice right now — please select or type a reason.');
        }
      };

      recognition.onend = () => {
        setListeningVoice(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setListeningVoice(true);
      setVoiceNote('Listening... speak your cancellation reason clearly.');
      recognition.start();
    } catch {
      setListeningVoice(false);
      recognitionRef.current = null;
      setVoiceNote('Voice mic could not start — please pick a quick reason or type below.');
    }
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    setCancelError(null);
    stopVoiceRecognition();

    const check = validateCancelOrderInput({ reason: cancelReason });
    if (!check.valid || !check.trimmedReason) {
      setCancelError(check.error || 'Please provide a reason for cancelling.');
      return;
    }

    setCancellingOrder(true);
    try {
      const res = await cancelCustomerOrder(
        order.id,
        order.customerMobile,
        check.trimmedReason
      );
      setCancelOpen(false);
      setCancelReason('');
      setVoiceNote(null);
      onOrderCancelled?.(res.order);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : 'Unable to cancel this order.'
      );
    } finally {
      setCancellingOrder(false);
    }
  }

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setAddressError(null);
    const check = validateStructuredDeliveryAddress({
      name: order.customerName || 'Customer',
      fullAddress: draftFullAddress,
      nearbyLandmark: draftNearby,
      pinCode: draftPinCode,
    });
    if (!check.valid || !check.formattedAddress) {
      setAddressError(check.error || 'Invalid delivery address.');
      return;
    }
    setSavingAddress(true);
    try {
      const res = await updateOrderDeliveryAddress(
        order.id,
        order.customerMobile,
        check.formattedAddress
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
    <article
      className={`rounded-2xl border bg-white p-5 sm:p-6 ${
        isCancelled ? 'border-rose-200' : 'border-[#E6DFD3]'
      }`}
    >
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
            <span>{formatBookingDateTime(order.createdAt)}</span>
            {isCancelled && (
              <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                Cancelled
              </span>
            )}
          </div>
          <h3
            className={`mt-1 font-display text-lg font-semibold ${
              isCancelled ? 'text-rose-800' : 'text-zinc-900'
            }`}
          >
            {isCancelled
              ? 'Order Cancelled'
              : `${currentMeta.label} — ${order.currentLocation}`}
          </h3>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
          <div className="text-left sm:text-right">
            <p className="font-mono text-lg font-semibold text-zinc-900 tabular-nums">
              {formatINR(order.total)}
            </p>
            <p className="text-xs text-zinc-500">
              {order.items.reduce((sum, i) => sum + i.quantity, 0)} item(s)
            </p>
          </div>
          {canCancel && !cancelOpen && (
            <button
              type="button"
              onClick={() => {
                setCancelOpen(true);
                setCancelError(null);
                setVoiceNote(null);
                setEditingAddress(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel Order
            </button>
          )}
        </div>
      </div>

      {/* Inline Customer Cancellation Form (Quick Presets + Typing + Voice Mic) */}
      {canCancel && cancelOpen && (
        <form
          onSubmit={handleConfirmCancel}
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-zinc-900">
                Cancel Order {order.id}
              </h4>
              <p className="mt-0.5 text-xs text-zinc-600">
                Pick a reason below, type your own reason, or tap{' '}
                <span className="font-semibold text-zinc-800">Speak Reason</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                listeningVoice
                  ? 'border-[#C2410C] bg-[#C2410C] text-white'
                  : 'border-[#DED7CB] bg-white text-zinc-800 hover:border-[#C2410C] hover:text-[#C2410C]'
              }`}
            >
              {listeningVoice ? (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  Stop Listening
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 text-[#C2410C]" />
                  Speak Reason
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {CANCEL_ORDER_REASONS.map((preset) => {
              const selected =
                cancelReason.trim().toLowerCase() === preset.toLowerCase();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setCancelReason(preset);
                    setCancelError(null);
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                      : 'border-[#DED7CB] bg-white text-zinc-700 hover:border-[#C2410C] hover:text-zinc-900'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor={`cancel-reason-${order.id}`}
              className="block text-xs font-semibold text-zinc-800 mb-1"
            >
              Cancellation Reason *
            </label>
            <textarea
              id={`cancel-reason-${order.id}`}
              rows={2}
              maxLength={250}
              value={cancelReason}
              onChange={(e) => {
                setCancelReason(e.target.value);
                if (cancelError) setCancelError(null);
              }}
              placeholder="Select a quick reason above, type your reason, or tap Speak Reason..."
              className="w-full rounded-xl border border-[#DED7CB] bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
            />
          </div>

          {voiceNote && (
            <p className="text-[11px] font-medium text-zinc-700">{voiceNote}</p>
          )}

          {cancelError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {cancelError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={cancellingOrder}
              className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 transition-colors disabled:opacity-60"
            >
              {cancellingOrder ? 'Cancelling...' : 'Confirm Cancel Order'}
            </button>
            <button
              type="button"
              onClick={() => {
                stopVoiceRecognition();
                setCancelOpen(false);
                setCancelError(null);
                setVoiceNote(null);
              }}
              className="rounded-xl border border-[#DED7CB] bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-[#FAF8F5] transition-colors"
            >
              Keep Order
            </button>
          </div>
        </form>
      )}

      {/* Cancelled Summary or 5-Stage Visual Delivery Stepper */}
      {isCancelled ? (
        <div className="my-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>Order Cancelled by Customer</span>
            </p>
            <span className="text-[11px] font-medium text-rose-700">
              {formatBookingDateTime(order.cancelledAt || order.updatedAt)}
            </span>
          </div>
          <p className="text-xs text-rose-900">
            <span className="font-semibold">Reason:</span>{' '}
            {order.cancellationReason || 'Cancelled by customer'}
          </p>
        </div>
      ) : (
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
      )}

      {/* Current Reach & Customer Delivery Details */}
      <div className="grid grid-cols-1 gap-4 border-t border-[#EAE5DC] pt-4 md:grid-cols-2">
        <div className="rounded-xl bg-[#FAF8F5] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
            <Truck className="h-3.5 w-3.5 text-[#C2410C]" />
            <span>{isCancelled ? 'Order Status' : 'Where Delivery Has Reached'}</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-zinc-900">
            {isCancelled ? 'Cancelled before delivery' : order.currentLocation}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {isCancelled ? (
              <>
                Shop: <span className="font-medium text-zinc-900">{order.shopName}</span>
              </>
            ) : (
              <>
                Partner: <span className="font-medium text-zinc-900">{order.courierName}</span>
              </>
            )}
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
                  const fresh = parseDeliveryAddress(order.customerAddress);
                  setDraftFullAddress(fresh.fullAddress);
                  setDraftNearby(fresh.nearbyLandmark);
                  setDraftPinCode(fresh.pinCode);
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
                {order.currentStage === 'cancelled'
                  ? 'Cancelled'
                  : order.currentStage === 'delivered'
                  ? 'Delivered'
                  : 'Out for delivery'}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm font-semibold text-zinc-900">
            {order.customerName}
          </p>
          {order.customerMobile && (
            <p className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-700">
              <Phone className="h-3 w-3 shrink-0 text-zinc-500" />
              <span>{order.customerMobile}</span>
            </p>
          )}

          {editingAddress ? (
            <form onSubmit={handleSaveAddress} className="mt-2 space-y-2">
              <label
                htmlFor={`order-addr-${order.id}`}
                className="block text-[11px] font-semibold text-zinc-700"
              >
                Full Delivery Address
              </label>
              <textarea
                id={`order-addr-${order.id}`}
                rows={2}
                required
                value={draftFullAddress}
                onChange={(e) => setDraftFullAddress(e.target.value)}
                placeholder="House / Flat No., Street, Area, City"
                className="w-full rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={draftNearby}
                  onChange={(e) => setDraftNearby(e.target.value)}
                  placeholder="Nearby Landmark"
                  aria-label="Nearby Landmark"
                  className="w-full rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={draftPinCode}
                  onChange={(e) =>
                    setDraftPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Pin Code"
                  aria-label="Pin Code"
                  className="w-full rounded-lg border border-[#DED7CB] bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#C2410C] focus:outline-none"
                />
              </div>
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
            <div className="mt-1 space-y-1.5">
              <p className="flex items-start gap-1.5 text-xs text-zinc-700">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
                <span>{parsedAddr.fullAddress || order.customerAddress || 'No delivery address added yet'}</span>
              </p>
              {(parsedAddr.nearbyLandmark || parsedAddr.pinCode) && (
                <div className="flex flex-wrap items-center gap-1.5 pl-5">
                  {parsedAddr.nearbyLandmark && (
                    <span className="rounded-md border border-[#E6DFD3] bg-white px-2 py-0.5 text-[11px] text-zinc-700">
                      Nearby: <strong className="font-semibold text-zinc-900">{parsedAddr.nearbyLandmark}</strong>
                    </span>
                  )}
                  {parsedAddr.pinCode && (
                    <span className="rounded-md border border-[#E6DFD3] bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-700">
                      Pin Code: <strong className="font-semibold text-zinc-900">{parsedAddr.pinCode}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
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
            {order.items.map((item, idx) => {
              const packingItem = resolveOrderItemPackingInfo(item, products);
              const imgKey = `${order.id}-${item.productId}-${idx}`;
              const step = itemImgFallbackStep[imgKey];
              const activeImgSrc =
                step === 'broken'
                  ? ''
                  : step === 'fallback'
                  ? packingItem.fallbackImageUrl
                  : packingItem.imageUrl || packingItem.fallbackImageUrl;
              const triggerItemFallback = () =>
                setItemImgFallbackStep((prev) => ({
                  ...prev,
                  [imgKey]:
                    prev[imgKey] === undefined &&
                    packingItem.fallbackImageUrl &&
                    packingItem.fallbackImageUrl !== activeImgSrc
                      ? 'fallback'
                      : 'broken',
                }));
              return (
                <li
                  key={imgKey}
                  className="flex items-center gap-3 rounded-xl border border-[#EAE5DC] bg-white p-2.5"
                >
                  {activeImgSrc ? (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#EAE5DC] bg-white p-1">
                      <img
                        src={activeImgSrc}
                        alt={packingItem.name}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          if (e.currentTarget.naturalWidth === 0) {
                            triggerItemFallback();
                          }
                        }}
                        onError={triggerItemFallback}
                        className="h-full w-full bg-white object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#EAE5DC] bg-[#FAF8F5]">
                      <Package className="h-4 w-4 text-zinc-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="break-words text-sm font-medium text-zinc-900 leading-snug">
                      {packingItem.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded border border-[#E6DFD3] bg-[#FAF8F5] px-1.5 py-0.5 font-medium text-zinc-700">
                        {packingItem.category}
                      </span>
                      <span className="font-mono text-zinc-500 tabular-nums">
                        Qty {packingItem.quantity} × {formatINR(packingItem.unitPrice)}
                      </span>
                    </div>
                  </div>
                  <p className="font-mono text-sm font-semibold text-zinc-900 tabular-nums shrink-0">
                    {formatINR(packingItem.lineTotal)}
                  </p>
                </li>
              );
            })}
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
                  className={`rounded-xl border px-3 py-2.5 text-xs ${
                    entry.stage === 'cancelled'
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-[#EAE5DC] bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        entry.stage === 'cancelled' ? 'text-rose-800' : 'text-zinc-900'
                      }`}
                    >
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
