export interface Database {
  public: {
    Tables: {
      photos: {
        Row: {
          id: string;
          user_id: string;
          upload_date: string;
          original_url: string;
          aligned_url: string | null;
          eye_coordinates: {
            // Convention: leftEye corresponds to the eye that appears on the LEFT
            // side of the image when the face is upright (i.e. subject's RIGHT eye).
            // rightEye is subject's LEFT eye (appears on the right side of an upright image).
            // This convention lets alignPhoto use a single rotation for any orientation.
            leftEye: { x: number; y: number };
            rightEye: { x: number; y: number };
            confidence: number;
            imageWidth: number;
            imageHeight: number;
            // Optional quality signals (populated from MediaPipe blendshapes + sanity checks).
            eyesOpen?: number;  // 0-1, where 1 = fully open. Derived from eyeBlink blendshapes.
            faceWidth?: number; // Pixel width of face bounding box in source image. Used for outlier checks.
            irisAgreement?: number; // 0-1, 1 = iris centers agree perfectly with corner-derived eye centers.
          } | null;
          alignment_transform: {
            translateX: number;
            translateY: number;
            rotation: number;
            scale: number;
          } | null;
          metadata: Record<string, unknown> | null;
          created_at: string;
          // Client-side only: signed URLs (not stored in DB)
          signed_original_url?: string;
          signed_aligned_url?: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          upload_date: string;
          original_url: string;
          aligned_url?: string | null;
          eye_coordinates?: Database['public']['Tables']['photos']['Row']['eye_coordinates'];
          alignment_transform?: Database['public']['Tables']['photos']['Row']['alignment_transform'];
          metadata?: Record<string, unknown> | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          upload_date?: string;
          original_url?: string;
          aligned_url?: string | null;
          eye_coordinates?: Database['public']['Tables']['photos']['Row']['eye_coordinates'];
          alignment_transform?: Database['public']['Tables']['photos']['Row']['alignment_transform'];
          metadata?: Record<string, unknown> | null;
          created_at?: string;
        };
      };
      user_settings: {
        Row: {
          user_id: string;
          target_eye_position: { x: number; y: number };
          reminder_time: string | null;
          timezone: string;
          baby_birthdate: string | null; // YYYY-MM-DD format
          baby_name: string | null;
          reminder_email: string | null;
          reminders_enabled: boolean; // For email reminders
          push_subscription: Record<string, unknown> | null;
          push_enabled: boolean; // For push notifications
          invite_code: string | null;
          onboarding_completed: boolean;
          join_code_prompted: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          target_eye_position?: { x: number; y: number };
          reminder_time?: string | null;
          timezone?: string;
          baby_birthdate?: string | null;
          baby_name?: string | null;
          reminder_email?: string | null;
          reminders_enabled?: boolean;
          push_subscription?: Record<string, unknown> | null;
          push_enabled?: boolean;
          invite_code?: string | null;
          onboarding_completed?: boolean;
          join_code_prompted?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          target_eye_position?: { x: number; y: number };
          reminder_time?: string | null;
          timezone?: string;
          baby_birthdate?: string | null;
          baby_name?: string | null;
          reminder_email?: string | null;
          reminders_enabled?: boolean;
          push_subscription?: Record<string, unknown> | null;
          push_enabled?: boolean;
          invite_code?: string | null;
          onboarding_completed?: boolean;
          join_code_prompted?: boolean;
          created_at?: string;
          updated_at?: string;
        };
      };
      user_shares: {
        Row: {
          id: string;
          owner_user_id: string;
          shared_user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_user_id: string;
          shared_user_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_user_id?: string;
          shared_user_id?: string;
          created_at?: string;
        };
      };
      milestone_achievements: {
        Row: {
          id: string;
          user_id: string;
          milestone_id: string; // References milestone.id from data/milestones.ts
          achieved_date: string; // YYYY-MM-DD format
          photo_id: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          milestone_id: string;
          achieved_date: string;
          photo_id?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          milestone_id?: string;
          achieved_date?: string;
          photo_id?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      places: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          latitude: number;
          longitude: number;
          address: string | null;
          category: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          description?: string | null;
          latitude: number;
          longitude: number;
          address?: string | null;
          category?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          description?: string | null;
          latitude?: number;
          longitude?: number;
          address?: string | null;
          category?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      photo_places: {
        Row: {
          id: string;
          photo_id: string;
          place_id: string;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          photo_id: string;
          place_id: string;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          photo_id?: string;
          place_id?: string;
          notes?: string | null;
          created_at?: string;
        };
      };
      place_visits: {
        Row: {
          id: string;
          place_id: string;
          user_id: string;
          visit_date: string; // YYYY-MM-DD format
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          place_id: string;
          user_id: string;
          visit_date: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          place_id?: string;
          user_id?: string;
          visit_date?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
    };
    Views: {
      places_with_stats: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          latitude: number;
          longitude: number;
          address: string | null;
          category: string | null;
          created_at: string;
          updated_at: string;
          first_visit_date: string | null;
          photo_count: number;
          visit_count: number;
          visit_dates: string[];
        };
      };
    };
    Functions: {
      join_album_by_code: {
        Args: {
          p_code: string;
        };
        Returns: {
          success: boolean;
          owner_user_id: string | null;
          baby_birthdate: string | null;
          baby_name: string | null;
          error?: string;
        };
      };
    };
  };
}
