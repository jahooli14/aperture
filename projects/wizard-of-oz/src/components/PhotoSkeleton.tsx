import { motion } from 'framer-motion';

interface PhotoSkeletonProps {
  count?: number;
}

export function PhotoSkeleton({ count = 6 }: PhotoSkeletonProps) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <motion.div
          key={index}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: index * 0.04 }}
          className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-linen-100 shadow-soft border border-linen-200/60"
        >
          {/* Warm linen shimmer effect */}
          <div className="absolute inset-0 bg-gradient-to-r from-linen-100 via-linen-200/80 to-linen-100 animate-shimmer bg-[length:200%_100%]" />

          {/* Date placeholder - bottom overlay */}
          <div className="absolute bottom-0 left-0 right-0 p-3">
            <div className="h-3 md:h-3.5 w-16 bg-linen-200/90 rounded-full" />
          </div>
        </motion.div>
      ))}
    </>
  );
}
