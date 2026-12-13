import React from 'react';
import { Bell, Check, ExternalLink, Zap, Footprints, Dumbbell, Droplets, HeartPulse } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FitnessNotificationItem } from '../../types/fitness';

interface FitnessNotificationProps {
  notifications: FitnessNotificationItem[];
  onMarkRead: (id: string) => void;
}

export const FitnessNotification: React.FC<FitnessNotificationProps> = ({
  notifications,
  onMarkRead,
}) => {
  const getIcon = (type: string) => {
    switch (type) {
      case 'INACTIVITY':
        return <Zap className="w-4 h-4 text-amber-500" />;
      case 'STEP_PROXIMITY':
        return <Footprints className="w-4 h-4 text-orange-500" />;
      case 'WORKOUT_REMINDER':
        return <Dumbbell className="w-4 h-4 text-indigo-500" />;
      case 'HYDRATION':
        return <Droplets className="w-4 h-4 text-blue-500" />;
      case 'RECOVERY':
        return <HeartPulse className="w-4 h-4 text-purple-500" />;
      default:
        return <Bell className="w-4 h-4 text-gray-500" />;
    }
  };

  if (notifications.length === 0) {
    return (
      <div className="p-6 text-center text-gray-400 bg-white rounded-3xl border border-gray-100">
        <Bell className="w-8 h-8 mx-auto mb-2 text-gray-300 opacity-60" />
        <p className="text-xs font-medium">No recent fitness notifications</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-gray-100">
        <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
          <Bell className="w-4 h-4 text-orange-500" />
          Fitness Notifications
        </h4>
        <span className="text-[10px] text-gray-400 font-medium">
          {notifications.filter((n) => !n.is_read).length} unread
        </span>
      </div>

      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
        {notifications.map((notif) => (
          <div
            key={notif.id}
            className={`p-3 rounded-2xl border transition-all text-xs ${
              notif.is_read
                ? 'bg-gray-50/60 border-gray-100 text-gray-500'
                : 'bg-orange-50/40 border-orange-100 text-gray-800 shadow-2xs'
            }`}
          >
            <div className="flex items-start justify-between gap-2 mb-1">
              <div className="flex items-center space-x-2">
                <div className="w-6 h-6 rounded-lg bg-white border border-gray-100 flex items-center justify-center flex-shrink-0 shadow-2xs">
                  {getIcon(notif.type)}
                </div>
                <span className="font-bold text-gray-900">{notif.title}</span>
              </div>

              {!notif.is_read && (
                <button
                  onClick={() => onMarkRead(notif.id)}
                  className="p-1 rounded-md text-gray-400 hover:text-emerald-600 transition"
                  title="Mark as read"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <p className="text-gray-600 leading-relaxed pl-8 mb-2">
              {notif.message}
            </p>

            {notif.link_url && (
              <div className="pl-8 flex justify-end">
                <Link
                  to={notif.link_url}
                  className="text-[11px] font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1"
                >
                  View <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
