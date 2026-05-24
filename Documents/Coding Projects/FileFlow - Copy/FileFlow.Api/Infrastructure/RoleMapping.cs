namespace FileFlow.Api.Infrastructure;

public static class RoleMapping
{
    public const string User = "user";

    public static string NormalizeManagedTargetRole(string? value)
    {
        return value switch
        {
            Models.FileFlowRoles.Admin => Models.FileFlowRoles.Admin,
            Models.FileFlowRoles.DepartmentHead => Models.FileFlowRoles.DepartmentHead,
            Models.FileFlowRoles.BacSecretariat => Models.FileFlowRoles.BacSecretariat,
            _ => Models.FileFlowRoles.Employee
        };
    }

    public static string GetStoredSystemRole(string? orgRole)
    {
        return orgRole == Models.FileFlowRoles.Admin ? Models.FileFlowRoles.Admin : User;
    }

    public static string? GetStoredOrgRole(string? targetRole)
    {
        return targetRole == Models.FileFlowRoles.Admin ? null : NormalizeManagedTargetRole(targetRole);
    }

    public static bool IsPrivileged(string? role)
    {
        return role == Models.FileFlowRoles.SuperAdmin || role == Models.FileFlowRoles.Admin;
    }
}
