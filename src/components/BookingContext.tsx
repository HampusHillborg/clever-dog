import React, { createContext, useContext, useState, ReactNode } from 'react';
import BookingForm from './BookingForm';

interface BookingContextType {
  openBookingForm: () => void;
  openBoardingForm: () => void;
  closeBookingForm: () => void;
}

const BookingContext = createContext<BookingContextType | undefined>(undefined);

export const useBooking = () => {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error("useBooking must be used within a BookingProvider");
  }
  return context;
};

export const BookingProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [formSession, setFormSession] = useState<{ initialInquiryType: '' | 'boarding' } | null>(null);
  const openBookingForm = () => setFormSession({ initialInquiryType: '' });
  const openBoardingForm = () => setFormSession({ initialInquiryType: 'boarding' });
  const closeBookingForm = () => setFormSession(null);

  return (
    <BookingContext.Provider value={{ openBookingForm, openBoardingForm, closeBookingForm }}>
      {children}
      {formSession && <BookingForm {...formSession} onClose={closeBookingForm} />}
    </BookingContext.Provider>
  );
};
