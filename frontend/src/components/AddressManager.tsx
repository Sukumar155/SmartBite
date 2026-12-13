import React, { useState } from 'react';
import { UserAddress } from '../types';
import { api } from '../api/client';
import {
  MapPin,
  Plus,
  CheckCircle2,
  Pencil,
  Trash2,
  Star,
  AlertCircle,
  LocateFixed,
} from 'lucide-react';

interface AddressManagerProps {
  addresses: UserAddress[];
  selectedAddressId?: string;
  onSelectAddress?: (id: string) => void;
  onRefreshAddresses: (preferredSelectedId?: string) => Promise<void>;
  selectable?: boolean;
  title?: string;
}

interface AddressFormState {
  label: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  latitudeInput: string;
  longitudeInput: string;
  isDefault: boolean;
}

const DEFAULT_FORM_STATE: AddressFormState = {
  label: 'Home',
  addressLine1: '',
  addressLine2: '',
  landmark: '',
  city: '',
  state: '',
  postalCode: '',
  latitudeInput: '',
  longitudeInput: '',
  isDefault: true,
};

export const AddressManager: React.FC<AddressManagerProps> = ({
  addresses,
  selectedAddressId,
  onSelectAddress,
  onRefreshAddresses,
  selectable = false,
  title = 'Delivery Address',
}) => {
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<AddressFormState>(DEFAULT_FORM_STATE);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [busyAddressId, setBusyAddressId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');

  const openCreateModal = () => {
    setEditingId(null);
    setModalError('');
    setFormState({
      ...DEFAULT_FORM_STATE,
      isDefault: addresses.length === 0,
    });
    setShowModal(true);
  };

  const openEditModal = (addr: UserAddress) => {
    setEditingId(addr.id);
    setModalError('');
    setFormState({
      label: addr.label || 'Home',
      addressLine1: addr.address_line1 || '',
      addressLine2: addr.address_line2 || '',
      landmark: addr.landmark || addr.locality || '',
      city: addr.city || '',
      state: addr.state || '',
      postalCode: addr.postal_code || '',
      latitudeInput:
        addr.latitude !== null && addr.latitude !== undefined ? String(addr.latitude) : '',
      longitudeInput:
        addr.longitude !== null && addr.longitude !== undefined ? String(addr.longitude) : '',
      isDefault: Boolean(addr.is_default),
    });
    setShowModal(true);
  };

  const handleUseCurrentLocation = () => {
    setModalError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setModalError('Browser geolocation is unavailable. Please enter latitude and longitude manually.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setFormState((prev) => ({
          ...prev,
          latitudeInput: position.coords.latitude.toFixed(6),
          longitudeInput: position.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      (geoErr) => {
        setModalError(
          geoErr.message || 'Unable to read current location. Please enter coordinates manually.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    const parsedLat = Number(formState.latitudeInput.trim());
    const parsedLng = Number(formState.longitudeInput.trim());
    if (
      !formState.latitudeInput.trim() ||
      !formState.longitudeInput.trim() ||
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setModalError(
        'Please provide valid coordinates (latitude between -90 and 90, longitude between -180 and 180) or click Use Current Location.'
      );
      return;
    }

    setSubmitting(true);

    const payload = {
      label: formState.label.trim() || 'Home',
      addressLine1: formState.addressLine1.trim(),
      addressLine2: formState.addressLine2.trim() || undefined,
      landmark: formState.landmark.trim() || undefined,
      locality: formState.landmark.trim() || formState.addressLine2.trim() || undefined,
      city: formState.city.trim(),
      state: formState.state.trim(),
      postalCode: formState.postalCode.trim(),
      latitude: parsedLat,
      longitude: parsedLng,
      isDefault: formState.isDefault,
    };

    try {
      const res: any = editingId
        ? await api.put(`/users/addresses/${editingId}`, payload)
        : await api.post('/users/addresses', payload);

      if (res.success) {
        setShowModal(false);
        setEditingId(null);
        await onRefreshAddresses(res.address?.id);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to save address');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    setActionError('');
    setBusyAddressId(addressId);
    try {
      const res: any = await api.put(`/users/addresses/${addressId}/default`);
      if (res.success) {
        await onRefreshAddresses(addressId);
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to set default address');
    } finally {
      setBusyAddressId(null);
    }
  };

  const handleDelete = async (addressId: string) => {
    if (!window.confirm('Are you sure you want to delete this address?')) {
      return;
    }

    setActionError('');
    setBusyAddressId(addressId);
    try {
      const res: any = await api.delete(`/users/addresses/${addressId}`);
      if (res.success) {
        const nextPreferred = selectedAddressId === addressId ? undefined : selectedAddressId;
        await onRefreshAddresses(nextPreferred);
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to delete address');
    } finally {
      setBusyAddressId(null);
    }
  };

  return (
    <>
      <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <h2 className="text-sm font-bold text-gray-900 flex items-center space-x-2">
            <MapPin className="w-4 h-4 text-orange-500" />
            <span>{title}</span>
          </h2>
          <button
            type="button"
            onClick={openCreateModal}
            className="text-xs text-orange-600 hover:text-orange-700 font-bold flex items-center space-x-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New</span>
          </button>
        </div>

        {actionError && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {addresses.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-xs text-gray-500 mb-3">No saved address found</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-4 py-2 rounded-xl shadow transition"
            >
              Add Address
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {addresses.map((addr) => {
              const isSelected = selectable ? selectedAddressId === addr.id : Boolean(addr.is_default);
              const isBusy = busyAddressId === addr.id;
              const areaLine = addr.locality || addr.landmark;

              return (
                <div
                  key={addr.id}
                  onClick={() => {
                    if (selectable && onSelectAddress) {
                      onSelectAddress(addr.id);
                    }
                  }}
                  className={`p-4 rounded-xl border-2 transition flex flex-col justify-between space-y-3 ${
                    selectable ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-orange-500 bg-orange-50/40 shadow-sm'
                      : 'border-gray-200 hover:border-gray-300 bg-white'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                          {addr.label}
                        </span>
                        {addr.is_default && (
                          <span className="text-[10px] font-bold bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
                            Default
                          </span>
                        )}
                      </div>
                      {selectable && isSelected && <CheckCircle2 className="w-4 h-4 text-orange-500 flex-shrink-0" />}
                    </div>

                    <p className="text-xs text-gray-600 font-medium leading-relaxed">
                      {addr.address_line1}
                      {areaLine ? `, ${areaLine}` : ''}, {addr.city}
                      {addr.state ? `, ${addr.state}` : ''} - {addr.postal_code}
                    </p>
                  </div>

                  <div
                    className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2 text-[11px] font-bold"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div>
                      {!addr.is_default && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetDefault(addr.id)}
                          className="text-orange-600 hover:text-orange-700 flex items-center space-x-1 disabled:opacity-50"
                        >
                          <Star className="w-3 h-3" />
                          <span>Set Default</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(addr)}
                        className="text-gray-600 hover:text-gray-900 flex items-center space-x-1 disabled:opacity-50"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(addr.id)}
                        className="text-red-500 hover:text-red-700 flex items-center space-x-1 disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Address Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">
              {editingId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
            </h3>

            {modalError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveAddress} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Label (Home/Work/Other)</label>
                <input
                  type="text"
                  required
                  value={formState.label}
                  onChange={(e) => setFormState({ ...formState, label: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Flat / House / Building</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={formState.addressLine1}
                  onChange={(e) => setFormState({ ...formState, addressLine1: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Street / Locality / Landmark</label>
                <input
                  type="text"
                  value={formState.landmark}
                  onChange={(e) => setFormState({ ...formState, landmark: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">City</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="e.g. Bengaluru"
                    value={formState.city}
                    onChange={(e) => setFormState({ ...formState, city: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">State</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="e.g. Karnataka"
                    value={formState.state}
                    onChange={(e) => setFormState({ ...formState, state: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">PIN Code</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    placeholder="e.g. 560038"
                    value={formState.postalCode}
                    onChange={(e) => setFormState({ ...formState, postalCode: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
                <label className="flex items-center space-x-2 pt-4 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isDefault}
                    onChange={(e) => setFormState({ ...formState, isDefault: e.target.checked })}
                    className="rounded border-gray-300 text-orange-500 focus:ring-orange-500"
                  />
                  <span>Set as default</span>
                </label>
              </div>

              {/* Explicit Coordinates (never silently defaulted to fixed Indiranagar coordinates) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-gray-600 uppercase">Location Coordinates</label>
                  <button
                    type="button"
                    disabled={locating}
                    onClick={handleUseCurrentLocation}
                    className="text-[11px] font-bold text-orange-600 hover:text-orange-700 flex items-center space-x-1 disabled:opacity-50"
                  >
                    <LocateFixed className="w-3 h-3" />
                    <span>{locating ? 'Locating...' : 'Use Current Location'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    required
                    placeholder="Latitude (e.g. 12.9784)"
                    value={formState.latitudeInput}
                    onChange={(e) => setFormState({ ...formState, latitudeInput: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                  <input
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    required
                    placeholder="Longitude (e.g. 77.6408)"
                    value={formState.longitudeInput}
                    onChange={(e) => setFormState({ ...formState, longitudeInput: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingId ? 'Update Address' : 'Save Address'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
