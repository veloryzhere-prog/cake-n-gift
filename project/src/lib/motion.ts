import { Variants } from 'framer-motion';

export const fadeUp: Variants = {
  off: { opacity: 0, y: 8 },
  on: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

export const staggerContainer: Variants = {
  off: {},
  on: { transition: { staggerChildren: 0.06 } },
};

export const subtlePulse: Variants = {
  off: { scale: 1 },
  on: { scale: [1, 1.03, 1], transition: { duration: 0.9, ease: 'easeInOut' } },
};
