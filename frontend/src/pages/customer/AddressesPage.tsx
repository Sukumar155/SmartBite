import React from 'react';
import { useAddresses } from '../../context/AddressContext';
import { AddressManager } from '../../components/AddressManager';

export const AddressesPage: React.FC = () => {
  const { addresses, loading, refreshAddresses } = useAddresses();

  const handleRefresh = async () => {
    await refreshAddresses();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      <div>
        <h1 className="text-2xl font-black text-gray-900">Saved Addresses</h1>
        <p className="text-xs text-gray-500 font-medium">
          Add, edit, delete, or choose your default delivery address
        </p>
      </div>

      {loading && addresses.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-gray-200/80 shadow-sm text-center text-xs text-gray-500 font-semibold">
          Loading saved addresses...
        </div>
      ) : (
        <AddressManager
          addresses={addresses}
          onRefreshAddresses={handleRefresh}
          title="Your Delivery Addresses"
        />
      )}
    </div>
  );
};
