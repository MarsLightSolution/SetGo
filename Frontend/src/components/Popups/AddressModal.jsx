import React, { useState } from 'react';
import { t } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  showSuccessToast,
  showErrorToast,
  ToastifyContainer,
} from '../../Hooks/Tostify';

const AddressModal = ({ isOpen, onClose, onSave }) => {
  useTranslation(); // redraw in the new language when it changes
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [address, setAddress] = useState({
    firstName: '',
    lastName: '',
    suffix: '',
    street: '',
    houseNumber: '',
    postalCode: '',
    location: '',
  });

  if (!isOpen) return null;

  const handleInputChange = (e) => {
    setAddress({ ...address, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const { firstName, lastName, street, houseNumber, postalCode, location } = address;

    if (!firstName || !lastName || !street || !houseNumber || !postalCode || !location) {
      return showErrorToast('address.fillRequired');
    }

    setLoading(true);

    try {
      const fullAddress = `${firstName} ${lastName}, ${address.suffix || ''}, ${street} ${houseNumber}, ${postalCode}, ${location}`.trim();
      onSave(fullAddress);
      setShowForm(false);
      showSuccessToast('address.updated');
      onClose();
    } catch (error) {
      showErrorToast('common.somethingWentWrongDot');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/10 backdrop-brightness-75 z-50">
      <ToastifyContainer />
      <div className="bg-white rounded-lg p-6 w-full max-w-xl shadow-lg relative">
        <button
          onClick={onClose}
          className="absolute top-3 right-4 text-gray-500 hover:text-green-600 text-xl cursor-pointer"
        >
          ×
        </button>

        {showForm ? (
          <form className="space-y-3" onSubmit={handleSubmit}>
            <h2 className="text-lg font-semibold mb-4">{t('address.enter')}</h2>
            <input
              name="firstName"
              value={address.firstName}
              onChange={handleInputChange}
              placeholder={t('address.firstName')}
              className="w-full border rounded px-4 py-2 cursor-pointer"
            />
            <input
              name="lastName"
              value={address.lastName}
              onChange={handleInputChange}
              placeholder={t('address.lastName')}
              className="w-full border rounded px-4 py-2 cursor-pointer"
            />
            <input
              name="suffix"
              value={address.suffix}
              onChange={handleInputChange}
              placeholder={t('address.suffix')}
              className="w-full border rounded px-4 py-2 cursor-pointer"
            />
            <div className="flex gap-2">
              <input
                name="street"
                value={address.street}
                onChange={handleInputChange}
                placeholder={t('address.street')}
                className="flex-1 border rounded px-4 py-2 cursor-pointer"
              />
              <input
                name="houseNumber"
                value={address.houseNumber}
                onChange={handleInputChange}
                placeholder={t('address.houseNumber')}
                className="w-1/3 border rounded px-4 py-2 cursor-pointer"
              />
            </div>
            <div className="flex gap-2">
              <input
                name="postalCode"
                value={address.postalCode}
                onChange={handleInputChange}
                placeholder={t('address.postalCode')}
                className="flex-1 border rounded px-4 py-2 cursor-pointer"
              />
              <input
                name="location"
                value={address.location}
                onChange={handleInputChange}
                placeholder={t('address.city')}
                className="flex-1 border rounded px-4 py-2 cursor-pointer"
              />
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="border rounded-full px-5 py-1 text-sm text-green-600 hover:bg-gray-100 cursor-pointer"
              >
                {t('navbar.cancel')}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="bg-lime-400 rounded-full px-5 py-1 text-sm text-black font-semibold hover:bg-lime-500 flex items-center gap-2 cursor-pointer"
              >
                {loading && (
                  <svg
                    className="animate-spin h-4 w-4 text-black"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                      fill="none"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8z"
                    />
                  </svg>
                )}
                {loading ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <h2 className="text-lg font-semibold mb-4">{t('address.title')}</h2>
            <p className="mb-6 text-sm text-gray-700">{t('address.hint')}</p>
            <button
              onClick={() => setShowForm(true)}
              className="text-green-700 text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              <span className="text-lg">➕</span> {t('address.add')}
            </button>
            <div className="flex justify-end mt-6">
              <button
                onClick={onClose}
                className="bg-lime-400 rounded-full px-6 py-1 text-sm text-black font-semibold hover:bg-lime-500 cursor-pointer"
              >
                Ready
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AddressModal;
