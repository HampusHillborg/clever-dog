import React, { useEffect, useState, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { useBooking } from '../BookingContext';
import TrustBanner from '../TrustBanner';
import FloatingPaws from '../shared/FloatingPaws';

// Import the hero images in different sizes
import heroBackgroundLarge from '../../assets/images/hero/heroweb-large.webp';
import heroBackgroundMedium from '../../assets/images/hero/heroweb-medium.webp';
import heroBackgroundSmall from '../../assets/images/hero/heroweb-small.webp';

// Memoize the button to prevent unnecessary re-renders
const BookingButton = memo(({ onClick, text }: { onClick: () => void, text: string }) => (
  <motion.button
    onClick={onClick}
    className="btn bg-white text-orange-600 hover:bg-orange-50 text-sm md:text-base py-2 px-4 md:py-3 md:px-6 rounded-full font-semibold"
    whileHover={{ scale: 1.05 }}
    transition={{ type: 'spring', stiffness: 400, damping: 17 }}
  >
    {text}
  </motion.button>
));

BookingButton.displayName = 'BookingButton';

// Content component separated for better performance
const ContentSection = memo(({ t, openBookingForm }: { t: any, openBookingForm: () => void }) => (
  <>
    <h1 className="text-3xl md:text-6xl font-bold text-white mb-4 md:mb-6">
      {t('heroTitle')}
    </h1>
    <p className="text-lg md:text-xl text-white mb-6 md:mb-8 max-w-2xl mx-auto">
      {t('facility.description')}
    </p>
    <div className="flex flex-col sm:flex-row justify-center gap-3 md:gap-4">
      <motion.a
        href="#about"
        className="btn btn-primary text-sm md:text-base py-2 px-4 md:py-3 md:px-6 rounded-full"
        whileHover={{ scale: 1.05 }}
        transition={{ type: 'spring', stiffness: 400, damping: 17 }}
      >
        {t('cta')}
      </motion.a>
      <BookingButton onClick={openBookingForm} text={t('bookCta')} />
    </div>
    <a
      href="/hundpensionat"
      className="mt-3 inline-flex min-h-[44px] items-center rounded-full bg-black/60 px-5 py-2 text-sm font-semibold text-white underline underline-offset-4 hover:bg-black/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      {t('boardingPageCta')}
    </a>
  </>
));

ContentSection.displayName = 'ContentSection';

// Optimize image loading with simple static component
const HeroImage = memo(({ alt }: { alt: string }) => (
  <picture>
    <source media="(max-width: 480px)" srcSet={heroBackgroundSmall} />
    <source media="(max-width: 1024px)" srcSet={heroBackgroundMedium} />
    <source media="(min-width: 1025px)" srcSet={heroBackgroundLarge} />
    <img
      src={heroBackgroundSmall}
      alt={alt}
      width="1920"
      height="1080"
      loading="eager"
      fetchPriority="high"
      className="absolute inset-0 z-0 w-full h-full object-cover"
    />
  </picture>
));

HeroImage.displayName = 'HeroImage';

const StaffanstorpHeroSection: React.FC = () => {
  const { t } = useTranslation();
  const { openBookingForm } = useBooking();
  const prefersReducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(false);

  // Check if device is mobile - run only once to avoid layout thrashing
  useEffect(() => {
    const checkIfMobile = () => {
      setIsMobile(window.matchMedia('(max-width: 768px)').matches);
    };

    checkIfMobile();
    window.addEventListener('resize', checkIfMobile);

    return () => {
      window.removeEventListener('resize', checkIfMobile);
    };
  }, []);

  // Disable animations on mobile for better performance
  const shouldUseAnimations = !isMobile && !prefersReducedMotion;

  return (
    <div className="relative h-screen flex items-center justify-center overflow-hidden">
      {/* Background Image with Overlay - Responsive Image */}
      <HeroImage alt="Staffanstorp hunddagis - Etablerat hunddagis & pensionat" />
      <div className="absolute inset-0 z-0 bg-gradient-to-b from-black/60 via-black/40 to-orange-900/50" />

      {/* Floating Paws */}
      {shouldUseAnimations && (
        <FloatingPaws count={15} color="#ffffff" opacity={0.2} />
      )}

      {/* Content */}
      <div className="container relative z-10 text-center px-4">
        {shouldUseAnimations ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <ContentSection t={t} openBookingForm={openBookingForm} />

            {/* Trust Banner - Add with animation */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1, duration: 0.8 }}
              className="mt-8 flex justify-center"
            >
              <TrustBanner
                variant="dark"
                displayReview={!isMobile}
                className="max-w-md"
              />
            </motion.div>
          </motion.div>
        ) : (
          <div>
            <ContentSection t={t} openBookingForm={openBookingForm} />

            {/* Trust Banner - No animation for mobile */}
            <div className="mt-6 flex justify-center">
              <TrustBanner
                variant="dark"
                compact={isMobile}
                className="max-w-md"
              />
            </div>
          </div>
        )}
      </div>

      {/* Scroll down indicator - only show on desktop */}
      {shouldUseAnimations && (
        <motion.div
          className="absolute bottom-8 left-1/2 transform -translate-x-1/2 z-10"
          animate={{ y: [0, 10, 0] }}
          transition={{ repeat: Infinity, duration: 1.5 }}
        >
          <div className="w-8 h-12 border-2 border-white rounded-full flex justify-center pt-2">
            <div className="w-1 h-3 bg-white rounded-full animate-bounce" />
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default memo(StaffanstorpHeroSection);
