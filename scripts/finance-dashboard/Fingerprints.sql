SET NOCOUNT ON;
IF DB_NAME()<>N'Evora' THROW 51000,'Wrong SQL target',1;
DECLARE @table sysname,@sql nvarchar(max);
DECLARE c CURSOR LOCAL FAST_FORWARD FOR SELECT name FROM sys.tables WHERE is_ms_shipped=0 AND name NOT IN ('__EFMigrationsHistory') ORDER BY name;
OPEN c; FETCH NEXT FROM c INTO @table;
WHILE @@FETCH_STATUS=0 BEGIN
 SET @sql=N'SELECT N'''+REPLACE(@table,'''','''''')+N''' AS TableName,(SELECT COUNT_BIG(*) FROM dbo.'+QUOTENAME(@table)+N') AS [RowCount],CONVERT(varchar(64),HASHBYTES(''SHA2_256'',CONVERT(varbinary(max),(SELECT * FROM dbo.'+QUOTENAME(@table)+N' ORDER BY Id FOR JSON PATH, INCLUDE_NULL_VALUES))),2) AS Digest';
 EXEC sys.sp_executesql @sql; FETCH NEXT FROM c INTO @table;
END
CLOSE c; DEALLOCATE c;
