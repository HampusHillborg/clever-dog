import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FaTimes, FaUser, FaDog, FaEnvelope, FaPhone, FaQuestionCircle } from 'react-icons/fa';
import emailjs from '@emailjs/browser';
import { saveApplication } from '../lib/database';
import { sendBookingIntakeNotice } from '../lib/bookingIntakeNotice';
import { sanitizePhoneInput, isValidPhone, isValidEmail } from '../lib/validation';

interface BookingFormProps {
  isOpen: boolean;
  onClose: () => void;
}

const BookingForm: React.FC<BookingFormProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const formRef = useRef<HTMLFormElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formSuccess, setFormSuccess] = useState(false);
  const [formError, setFormError] = useState('');
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    dogName: '',
    dogBreed: '',
    dogGender: '',
    dogHeight: '',
    dogAge: '',
    isNeutered: '',
    inquiryType: '',
    additionalInfo: '',
    dogSocialization: '',
    problemBehaviors: '',
    allergies: '',
    startDate: '',
    endDate: '',
    partTimeDays: '',
    chipNumber: '',
    address: '',
    city: '',
    postalCode: '',
    personnummer: '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    // Telefonfältet får bara innehålla siffror/+/-/() — rensa bokstäver direkt.
    const next = name === 'phone' ? sanitizePhoneInput(value) : value;
    setFormData(prev => ({ ...prev, [name]: next }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validera e-post och telefon innan vi skickar.
    if (!isValidEmail(formData.email)) {
      setFormError('Ange en giltig e-postadress.');
      return;
    }
    if (formData.phone && !isValidPhone(formData.phone)) {
      setFormError('Ange ett giltigt telefonnummer (endast siffror).');
      return;
    }

    setIsSubmitting(true);
    setFormError('');

    try {
      // Save to Supabase first (don't wait for it to complete, but don't block email)
      // Start the save in the background but don't await it
      const savePromise = saveApplication({
        owner_name: formData.name,
        owner_email: formData.email,
        owner_phone: formData.phone || undefined,
        owner_address: formData.address || undefined,
        owner_city: formData.city || undefined,
        owner_postal_code: formData.postalCode || undefined,
        owner_personnummer: formData.personnummer || undefined,
        dog_name: formData.dogName || '',
        dog_breed: formData.dogBreed || undefined,
        dog_gender: formData.dogGender || undefined,
        dog_height: formData.dogHeight || undefined,
        dog_age: formData.dogAge || undefined,
        dog_chip_number: formData.chipNumber || undefined,
        is_neutered: formData.isNeutered || undefined,
        service_type: formData.inquiryType || '',
        days_per_week: formData.inquiryType === 'partTime' ? formData.partTimeDays : undefined,
        start_date: formData.startDate || undefined,
        end_date: formData.endDate || undefined,
        part_time_days: formData.partTimeDays || undefined,
        dog_socialization: formData.dogSocialization || undefined,
        problem_behaviors: formData.problemBehaviors || undefined,
        allergies: formData.allergies || undefined,
        additional_info: formData.additionalInfo || undefined,
      }).catch((error) => {
        console.error('Error saving application to database:', error);
        // Log but don't block email
      });

      // Don't wait for save to complete, but log when it finishes
      savePromise.then(() => {
        console.log('Application saved successfully');
      }).catch((error) => {
        console.error('Application save failed:', error);
      });

      // Prepare the EmailJS template parameters
      const templateParams = {
      from_name: formData.name,
      from_email: formData.email,
      phone: formData.phone,
      dog_name: formData.dogName,
      dog_breed: formData.dogBreed,
      dog_gender: formData.dogGender,
      dog_height: formData.dogHeight,
      dog_age: formData.dogAge,
      is_neutered: formData.isNeutered,
      inquiry_type: formData.inquiryType ? t(`booking.form.inquiryOptions.${formData.inquiryType}`) : '',
      dog_socialization: formData.dogSocialization,
      problem_behaviors: formData.problemBehaviors,
      allergies: formData.allergies,
      start_date: formData.startDate,
      end_date: formData.endDate,
      part_time_days: formData.partTimeDays,
      chip_number: formData.chipNumber,
      address: formData.address,
      city: formData.city,
      postal_code: formData.postalCode,
      personnummer: formData.personnummer,
      additional_info: formData.additionalInfo,
      reply_to: formData.email,
      request_date: new Date().toLocaleDateString()
    };


      // Replace with your actual EmailJS Service ID, Template ID, and Public Key
      await emailjs.send(
        import.meta.env.VITE_EMAILJS_SERVICE_ID, 
        import.meta.env.VITE_EMAILJS_BOOKING_TEMPLATE_ID,
        templateParams,
        import.meta.env.VITE_EMAILJS_PUBLIC_KEY
      );

      // Only after the original inbox accepted the inquiry. Never block the
      // customer's receipt (or retry the original mail) if the notice fails.
      if (import.meta.env.VITE_BOOKING_INTAKE_NOTICE === 'true') {
        void sendBookingIntakeNotice({
          inquiryType: formData.inquiryType,
          dogName: formData.dogName,
          startDate: formData.startDate,
          endDate: formData.endDate,
        }).catch(() => console.warn('Booking intake notice could not be submitted'));
      }

      // Send auto-reply to the customer
      const autoReplyParams = {
        from_name: formData.name,
        from_email: formData.email,
        dog_name: formData.dogName,
        inquiry_type: formData.inquiryType ? t(`booking.form.inquiryOptions.${formData.inquiryType}`) : '',
        request_date: new Date().toLocaleDateString(),
        reply_to: 'info@cleverdog.se', // Your email for replies
      };

      await emailjs.send(
        import.meta.env.VITE_EMAILJS_SERVICE_ID,
        import.meta.env.VITE_EMAILJS_AUTOREPLY_TEMPLATE_ID,
        autoReplyParams,
        import.meta.env.VITE_EMAILJS_PUBLIC_KEY
      );

      setIsSubmitting(false);
      setFormSuccess(true);
      // Reset form after successful submission
      setFormData({
        name: '',
        email: '',
        phone: '',
        dogName: '',
        dogBreed: '',
        dogGender: '',
        dogHeight: '',
        dogAge: '',
        isNeutered: '',
        inquiryType: '',
        additionalInfo: '',
        dogSocialization: '',
        problemBehaviors: '',
        allergies: '',
        startDate: '',
        endDate: '',
        partTimeDays: '',
        chipNumber: '',
        address: '',
        city: '',
        postalCode: '',
        personnummer: '',
      });
      
      // Close the form after a short delay
      setTimeout(() => {
        onClose();
        setFormSuccess(false);
      }, 3000);
    } catch (error: unknown) {
      console.error('Error submitting form:', error);
      setIsSubmitting(false);
      setFormError(t('booking.form.errorMessage') || 'An error occurred when sending your booking request. Please try again later.');
    }
  };

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      role="dialog" 
      aria-modal="true"
      aria-labelledby="booking-form-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white z-10">
          <h3 id="booking-form-title" className="text-xl font-bold text-gray-900">{t('booking.title')}</h3>
          <button 
            onClick={onClose}
            className="text-gray-500 hover:text-gray-900 p-2 rounded-full hover:bg-gray-100 transition-colors"
            aria-label={t('close')}
          >
            <FaTimes />
          </button>
        </div>
        
        {formSuccess ? (
          <div className="p-6 text-center">
            <div className="mb-4 text-green-600 text-5xl">✓</div>
            <h4 className="text-xl font-medium mb-2">{t('booking.form.successTitle') || 'Thank you!'}</h4>
            <p>{t('booking.form.successMessage') || 'Thank you for your booking request! We will reply shortly.'}</p>
          </div>
        ) : (
          <form ref={formRef} onSubmit={handleSubmit} className="p-6">
            {/* Owner Information Section */}
            <div className="mb-6">
              <div className="flex items-center mb-4">
                <FaUser className="text-primary mr-2" />
                <h4 className="text-lg font-medium text-gray-900">{t('booking.form.ownerInfo')}</h4>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-gray-700">{t('booking.form.yourName')}</label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleChange}
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    placeholder={t('booking.form.yourNamePlaceholder')}
                    aria-required="true"
                  />
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                      <span className="flex items-center">
                        <FaEnvelope className="mr-1 text-xs" />
                        {t('booking.form.email')}
                      </span>
                    </label>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      required
                      value={formData.email}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                      aria-required="true"
                    />
                  </div>
                  
                  <div>
                    <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
                      <span className="flex items-center">
                        <FaPhone className="mr-1 text-xs" />
                        {t('booking.form.phone')}
                      </span>
                    </label>
                    <input
                      type="tel"
                      id="phone"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="chipNumber" className="block text-sm font-medium text-gray-700">
                    {t('booking.form.chipNumber')}
                  </label>
                  <input
                    type="text"
                    id="chipNumber"
                    name="chipNumber"
                    value={formData.chipNumber}
                    onChange={handleChange}
                    required
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                  />
                </div>

                <div>
                  <label htmlFor="address" className="block text-sm font-medium text-gray-700">
                    {t('booking.form.address')}
                  </label>
                  <input
                    type="text"
                    id="address"
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    required
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="city" className="block text-sm font-medium text-gray-700">
                      {t('booking.form.city')}
                    </label>
                    <input
                      type="text"
                      id="city"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      required
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="postalCode" className="block text-sm font-medium text-gray-700">
                      {t('booking.form.postalCode')}
                    </label>
                    <input
                      type="text"
                      id="postalCode"
                      name="postalCode"
                      value={formData.postalCode}
                      onChange={handleChange}
                      required
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="personnummer" className="block text-sm font-medium text-gray-700">
                    {t('booking.form.personnummer')}
                  </label>
                  <input
                    type="text"
                    id="personnummer"
                    name="personnummer"
                    value={formData.personnummer}
                    onChange={handleChange}
                    required
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                  />
                </div>
              </div>
            </div>
            
            {/* Dog Information Section */}
            <div className="mb-6">
              <div className="flex items-center mb-4">
                <FaDog className="text-primary mr-2" />
                <h4 className="text-lg font-medium text-gray-900">{t('booking.form.dogInfo')}</h4>
              </div>
              
              <div className="space-y-4">
                {/* First row: Name and Breed */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="dogName" className="block text-sm font-medium text-gray-700">{t('booking.form.dogName')}</label>
                    <input
                      type="text"
                      id="dogName"
                      name="dogName"
                      required
                      value={formData.dogName}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                      aria-required="true"
                    />
                  </div>
                  
                  <div>
                    <label htmlFor="dogBreed" className="block text-sm font-medium text-gray-700">{t('booking.form.dogBreed')}</label>
                    <input
                      type="text"
                      id="dogBreed"
                      name="dogBreed"
                      value={formData.dogBreed}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>
                
                {/* Second row: Gender and Height */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="dogGender" className="block text-sm font-medium text-gray-700">{t('booking.form.dogGender')}</label>
                    <select
                      id="dogGender"
                      name="dogGender"
                      value={formData.dogGender}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary text-gray-700"
                      aria-describedby="gender-description"
                    >
                      <option value="">{t('booking.form.selectGender')}</option>
                      <option value="male">{t('booking.form.male')}</option>
                      <option value="female">{t('booking.form.female')}</option>
                    </select>
                  </div>
                  
                  <div>
                    <label htmlFor="dogHeight" className="block text-sm font-medium text-gray-700">{t('booking.form.dogHeight')}</label>
                    <input
                      type="text"
                      id="dogHeight"
                      name="dogHeight"
                      value={formData.dogHeight}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                      placeholder={t('booking.form.dogHeightPlaceholder')}
                    />
                  </div>

                  <div>
                    <label htmlFor="dogAge" className="block text-sm font-medium text-gray-700">{t('booking.form.dogAge')}</label>
                    <input
                      type="text"
                      id="dogAge"
                      name="dogAge"
                      value={formData.dogAge}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                      placeholder={t('booking.form.dogAgePlaceholder')}
                    />
                  </div>
                </div>
                
                {/* Third row: Neutered status */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="isNeutered" className="block text-sm font-medium text-gray-700">{t('booking.form.isNeutered')}</label>
                    <select
                      id="isNeutered"
                      name="isNeutered"
                      value={formData.isNeutered}
                      onChange={handleChange}
                      className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary text-gray-700"
                    >
                      <option value="">{t('booking.form.select')}</option>
                      <option value="yes">{t('booking.form.yes')}</option>
                      <option value="no">{t('booking.form.no')}</option>
                    </select>
                  </div>
                  <div className="hidden md:block">
                    {/* Empty div to maintain grid layout */}
                  </div>
                </div>
              </div>
            </div>
            
            {/* Service Information */}
            <div className="mb-6">
              <div className="flex items-center mb-4">
                <FaQuestionCircle className="text-primary mr-2" />
                <h4 className="text-lg font-medium text-gray-900">{t('booking.form.serviceInfo')}</h4>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label htmlFor="inquiryType" className="block text-sm font-medium text-gray-700">{t('booking.form.inquiryType')}</label>
                  <select
                    id="inquiryType"
                    name="inquiryType"
                    value={formData.inquiryType}
                    onChange={handleChange}
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary text-gray-700"
                  >
                    <option value="">{t('booking.form.selectInquiry')}</option>
                    <option value="daycare">{t('booking.form.inquiryOptions.daycare')}</option>
                    <option value="partTime">{t('booking.form.inquiryOptions.partTime')}</option>
                    <option value="singleDay">{t('booking.form.inquiryOptions.singleDay')}</option>
                    <option value="boarding">{t('booking.form.inquiryOptions.boarding')}</option>
                    <option value="socialWalk">{t('booking.form.inquiryOptions.socialWalk')}</option>
                    <option value="question">{t('booking.form.inquiryOptions.question')}</option>
                  </select>
                </div>
                
                {/* Date inputs - show based on inquiry type */}
                {formData.inquiryType && (
                  <div className="space-y-4 mt-4">
                    {/* Single date services (single day, monthly, part-time) */}
                    {['singleDay', 'daycare', 'partTime'].includes(formData.inquiryType) && (
                      <div>
                        <label htmlFor="startDate" className="block text-sm font-medium text-gray-700">
                          {t('booking.form.startDate')}
                        </label>
                        <input
                          type="date"
                          id="startDate"
                          name="startDate"
                          value={formData.startDate}
                          onChange={handleChange}
                          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                        />
                      </div>
                    )}
                    
                    {/* Part-time days selection */}
                    {formData.inquiryType === 'partTime' && (
                      <div>
                        <label htmlFor="partTimeDays" className="block text-sm font-medium text-gray-700">
                          {t('booking.form.partTimeDays')}
                        </label>
                        <input
                          type="text"
                          id="partTimeDays"
                          name="partTimeDays"
                          value={formData.partTimeDays}
                          onChange={handleChange}
                          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                          placeholder={t('booking.form.partTimeDaysPlaceholder')}
                        />
                      </div>
                    )}
                    
                    {/* Date range services (boarding only) */}
                    {['boarding'].includes(formData.inquiryType) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="startDate" className="block text-sm font-medium text-gray-700">
                            {t('booking.form.startDate')}
                          </label>
                          <input
                            type="date"
                            id="startDate"
                            name="startDate"
                            value={formData.startDate}
                            onChange={handleChange}
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="endDate" className="block text-sm font-medium text-gray-700">
                            {t('booking.form.endDate')}
                          </label>
                          <input
                            type="date"
                            id="endDate"
                            name="endDate"
                            value={formData.endDate}
                            onChange={handleChange}
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
                
                {/* Display additional dog information fields except for "question" inquiry type */}
                {formData.inquiryType && 
                 formData.inquiryType !== 'question' && (
                  <div className="space-y-4 mt-4 border-t pt-4">
                    <div>
                      <label htmlFor="dogSocialization" className="block text-sm font-medium text-gray-700">
                        {t('booking.form.dogSocialization')}
                      </label>
                      <textarea
                        id="dogSocialization"
                        name="dogSocialization"
                        rows={2}
                        value={formData.dogSocialization}
                        onChange={handleChange}
                        className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                        placeholder={t('booking.form.dogSocializationPlaceholder')}
                      ></textarea>
                    </div>
                    
                    <div>
                      <label htmlFor="problemBehaviors" className="block text-sm font-medium text-gray-700">
                        {t('booking.form.problemBehaviors')}
                      </label>
                      <textarea
                        id="problemBehaviors"
                        name="problemBehaviors"
                        rows={2}
                        value={formData.problemBehaviors}
                        onChange={handleChange}
                        className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                        placeholder={t('booking.form.problemBehaviorsPlaceholder')}
                      ></textarea>
                    </div>
                    
                    <div>
                      <label htmlFor="allergies" className="block text-sm font-medium text-gray-700">
                        {t('booking.form.allergies')}
                      </label>
                      <textarea
                        id="allergies"
                        name="allergies"
                        rows={2}
                        value={formData.allergies}
                        onChange={handleChange}
                        className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                        placeholder={t('booking.form.allergiesPlaceholder')}
                      ></textarea>
                    </div>
                  </div>
                )}
                
                {/* Special section for general questions */}
                {formData.inquiryType === 'question' && (
                  <div className="space-y-4 mt-4 border-t pt-4">
                    <div className="bg-blue-50 p-4 rounded-lg">
                      <h4 className="text-lg font-medium text-blue-900 mb-2">
                        {t('booking.form.generalQuestion.title')}
                      </h4>
                      <p className="text-blue-700 text-sm mb-4">
                        {t('booking.form.generalQuestion.description')}
                      </p>
                    </div>
                  </div>
                )}
                
                <div>
                  <label htmlFor="additionalInfo" className="block text-sm font-medium text-gray-700">
                    {formData.inquiryType === 'question' 
                      ? t('booking.form.generalQuestion.questionLabel')
                      : t('booking.form.additionalInfo')
                    }
                  </label>
                  <textarea
                    id="additionalInfo"
                    name="additionalInfo"
                    rows={formData.inquiryType === 'question' ? 5 : 4}
                    value={formData.additionalInfo}
                    onChange={handleChange}
                    className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary"
                    placeholder={formData.inquiryType === 'question' 
                      ? t('booking.form.generalQuestion.questionPlaceholder')
                      : t('booking.form.additionalInfoPlaceholder')
                    }
                    required={formData.inquiryType === 'question'}
                  ></textarea>
                </div>
              </div>
            </div>
            
            {/* Submit Button */}
            <div className="mt-8">
              {formError && (
                <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-md">
                  {formError}
                </div>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className={`w-full bg-primary hover:bg-primary-dark text-white font-medium py-3 px-4 rounded-md shadow transition-colors ${isSubmitting ? 'opacity-70 cursor-not-allowed' : ''}`}
              >
                {isSubmitting ? t('booking.form.submitting') || 'Submitting...' : t('booking.form.submit')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default BookingForm; 