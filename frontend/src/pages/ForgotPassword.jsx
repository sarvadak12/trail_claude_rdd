import React from "react";
import { Link } from "react-router-dom";
import { Mail, ArrowLeft } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

// This version of RoadWatch runs on a local database without an email service,
// so password reset links cannot be sent. An admin can set a new password from
// the backend folder:  python db.py reset-password you@example.com NewPassword123
export default function ForgotPassword() {
  return (
    <AuthLayout
      icon={Mail}
      title="Forgot your password?"
      subtitle="Ask the RoadWatch admin to reset it"
      footer={
        <Link to="/login" className="text-primary font-medium hover:underline">
          <ArrowLeft className="w-3 h-3 inline mr-1" />Back to log in
        </Link>
      }
    >
      <div className="space-y-3 text-sm text-foreground">
        <p>
          RoadWatch stores accounts in its own database and does not send password-reset emails yet, so
          there is no reset link. The admin can set a new password for you from the backend folder:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-muted px-3 py-2 text-xs">
          python db.py reset-password you@example.com NewPassword123
        </pre>
        <p className="text-muted-foreground">
          If you know your current password, sign in and use{" "}
          <Link to="/reset-password" className="text-primary hover:underline">Change password</Link>.
        </p>
      </div>
    </AuthLayout>
  );
}
