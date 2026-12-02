import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';

export const IfPresent = () => ValidateIf((_object, value: unknown) => value !== undefined);
export const QueryBoolean = () =>
  Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value));

export class PageQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;

  get skip(): number {
    return (this.page - 1) * this.pageSize;
  }
}

export class CatalogQueryDto extends PageQueryDto {
  @IfPresent()
  @QueryBoolean()
  @IsBoolean()
  isActive?: boolean;
}
