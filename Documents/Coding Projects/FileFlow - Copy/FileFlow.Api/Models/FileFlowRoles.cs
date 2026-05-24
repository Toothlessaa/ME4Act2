namespace FileFlow.Api.Models;

public static class FileFlowRoles
{
    public const string SuperAdmin = "super_admin";
    public const string Admin = "admin";
    public const string DepartmentHead = "dept_head";
    public const string Employee = "employee";
    public const string BacSecretariat = "bac_secretariat";

    public static readonly string[] All =
    [
        SuperAdmin,
        Admin,
        DepartmentHead,
        Employee,
        BacSecretariat
    ];
}
