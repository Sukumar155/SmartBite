import React, { useState, useEffect } from 'react';
import { Store, MapPin, Bike, Navigation } from 'lucide-react';

interface MapViewProps {
  restaurantName: string;
  restaurantLocation?: { latitude: number; longitude: number };
  customerAddress: string;
  customerLocation?: { latitude: number; longitude: number };
  deliveryPartnerName?: string;
  partnerLocation?: { latitude: number; longitude: number; heading?: number };
  orderStatus: string;
  etaMinutes?: number;
}

export const MapView: React.FC<MapViewProps> = ({
  restaurantName,
  customerAddress,
  deliveryPartnerName = 'Delivery Executive',
  partnerLocation,
  orderStatus,
  etaMinutes = 25,
}) => {
  // Simulated progress along the delivery curve (0.0 to 1.0)
  const [progress, setProgress] = useState<number>(0.3);

  useEffect(() => {
    if (orderStatus === 'OUT_FOR_DELIVERY') {
      const interval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 0.95) return 0.2;
          return Number((prev + 0.05).toFixed(2));
        });
      }, 3000);
      return () => clearInterval(interval);
    } else if (orderStatus === 'PICKED_UP') {
      setProgress(0.2);
    } else if (orderStatus === 'DELIVERED') {
      setProgress(1.0);
    } else {
      setProgress(0.05);
    }
  }, [orderStatus]);

  // Coordinates on SVG canvas (600x320)
  const restX = 100;
  const restY = 220;
  const custX = 500;
  const custY = 100;

  // Compute rider position along quadratic bezier curve
  const t = progress;
  const ctrlX = 300;
  const ctrlY = 40;
  const riderX = (1 - t) * (1 - t) * restX + 2 * (1 - t) * t * ctrlX + t * t * custX;
  const riderY = (1 - t) * (1 - t) * restY + 2 * (1 - t) * t * ctrlY + t * t * custY;

  return (
    <div className="relative w-full h-80 bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 shadow-inner">
      {/* SVG Canvas Map */}
      <svg className="w-full h-full" viewBox="0 0 600 320" preserveAspectRatio="none">
        {/* Grid pattern styling */}
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          </pattern>
          <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="50%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
        </defs>

        <rect width="100%" height="100%" fill="url(#grid)" />

        {/* City Road Network Background Paths */}
        <path d="M0,160 Q200,120 400,180 T600,140" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" />
        <path d="M150,0 Q180,150 120,320" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
        <path d="M450,0 Q420,150 480,320" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />

        {/* Delivery Radius Geofence Circle around restaurant */}
        <circle cx={restX} cy={restY} r="70" fill="rgba(249, 115, 22, 0.08)" stroke="rgba(249, 115, 22, 0.3)" strokeDasharray="4 4" />

        {/* Active Delivery Route Path */}
        <path
          d={`M ${restX} ${restY} Q ${ctrlX} ${ctrlY} ${custX} ${custY}`}
          fill="none"
          stroke="url(#routeGrad)"
          strokeWidth="5"
          strokeDasharray="8 6"
          className="animate-pulse"
        />

        {/* Restaurant Pin Marker */}
        <g transform={`translate(${restX - 20}, ${restY - 20})`}>
          <circle cx="20" cy="20" r="18" fill="#ea580c" className="drop-shadow-lg" />
          <circle cx="20" cy="20" r="26" fill="none" stroke="#ea580c" strokeWidth="1.5" opacity="0.4" />
          <foreignObject x="6" y="6" width="28" height="28">
            <div className="flex items-center justify-center text-white">
              <Store className="w-5 h-5" />
            </div>
          </foreignObject>
        </g>

        {/* Customer Delivery Pin Marker */}
        <g transform={`translate(${custX - 20}, ${custY - 20})`}>
          <circle cx="20" cy="20" r="18" fill="#3b82f6" className="drop-shadow-lg" />
          <circle cx="20" cy="20" r="26" fill="none" stroke="#3b82f6" strokeWidth="1.5" opacity="0.4" />
          <foreignObject x="6" y="6" width="28" height="28">
            <div className="flex items-center justify-center text-white">
              <MapPin className="w-5 h-5" />
            </div>
          </foreignObject>
        </g>

        {/* Delivery Partner Live Vehicle Marker */}
        <g transform={`translate(${riderX - 22}, ${riderY - 22})`} className="transition-all duration-1000 ease-linear">
          <circle cx="22" cy="22" r="20" fill="#10b981" className="drop-shadow-xl animate-bounce" />
          <circle cx="22" cy="22" r="28" fill="none" stroke="#10b981" strokeWidth="2" opacity="0.6" />
          <foreignObject x="8" y="8" width="28" height="28">
            <div className="flex items-center justify-center text-white">
              <Bike className="w-6 h-6" />
            </div>
          </foreignObject>
        </g>
      </svg>

      {/* Overlays */}
      <div className="absolute top-3 left-3 bg-slate-900/90 backdrop-blur-md border border-slate-700 px-3 py-2 rounded-xl text-white shadow-lg">
        <div className="flex items-center space-x-2">
          <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-ping" />
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Live GPS Telemetry</span>
        </div>
        <p className="text-xs text-slate-300 font-medium mt-0.5">ETA: ~{etaMinutes} mins ({deliveryPartnerName})</p>
      </div>

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] text-slate-300 bg-slate-900/90 backdrop-blur px-4 py-2 rounded-xl border border-slate-700">
        <div className="truncate max-w-[45%]">
          <span className="text-orange-400 font-bold block truncate">From: {restaurantName}</span>
        </div>
        <div className="flex items-center text-emerald-400 font-bold px-2 py-0.5 bg-emerald-950/60 rounded border border-emerald-800">
          <Navigation className="w-3 h-3 mr-1" />
          <span>{orderStatus.replace(/_/g, ' ')}</span>
        </div>
        <div className="truncate max-w-[45%] text-right">
          <span className="text-blue-400 font-bold block truncate">To: {customerAddress}</span>
        </div>
      </div>
    </div>
  );
};
