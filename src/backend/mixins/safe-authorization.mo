import AccessControl "mo:caffeineai-authorization/access-control";
import Principal "mo:core/Principal";
import Challenges "mo:identity-attributes/Internal/Challenges";
import Verify "mo:identity-attributes/Internal/Verify";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";

// Local fork of the Caffeine authorization mixin.
//
// The upstream `_initialize_access_control` and sign-in-finish methods register
// the first non-anonymous caller as admin. That allowed anyone to front-run the
// controller bootstrap. This version keeps the same public surface but requires
// a controller until an admin has been assigned, and verifies II attributes
// before touching access-control state.
mixin (
  accessControlState : AccessControl.AccessControlState,
  onAttributesVerified : ?((Principal, Verify.IdentityAttributes) -> ()),
) {
  transient let challenges = Challenges.empty();

  func requireBootstrapAuthority(caller : Principal) {
    if (not accessControlState.adminAssigned and not caller.isController()) {
      Runtime.trap("Unauthorized: only a controller can initialize access control");
    };
  };

  public shared func _internet_identity_sign_in_start() : async Blob {
    await Challenges.issue<system>(challenges)
  };

  public shared ({ caller }) func _internet_identity_sign_in_finish()
    : async Result.Result<(), Verify.Error>
  {
    switch (Verify.verify<system>(challenges)) {
      case (#err e) #err e;
      case (#ok attrs) {
        // Verify first, then bootstrap/register. A successful II login before
        // the controller has claimed admin must not grant admin.
        requireBootstrapAuthority(caller);
        AccessControl.initialize(accessControlState, caller);
        switch (onAttributesVerified) {
          case null {};
          case (?cb) { cb(caller, attrs) };
        };
        #ok
      };
    }
  };

  public shared ({ caller }) func _initialize_access_control() : async () {
    requireBootstrapAuthority(caller);
    AccessControl.initialize(accessControlState, caller);
  };

  public query ({ caller }) func getCallerUserRole() : async AccessControl.UserRole {
    AccessControl.getUserRole(accessControlState, caller);
  };

  public shared ({ caller }) func assignCallerUserRole(user : Principal, role : AccessControl.UserRole) : async () {
    AccessControl.assignRole(accessControlState, caller, user, role);
  };

  public query ({ caller }) func isCallerAdmin() : async Bool {
    AccessControl.isAdmin(accessControlState, caller);
  };
}
