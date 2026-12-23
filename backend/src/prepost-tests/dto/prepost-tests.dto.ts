import { Transform } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';

const KINDS = ['quote', 'create'];
const ENVIRONMENTS = ['qa', 'production'];

export class StartRunDto {
  @IsIn(KINDS, { message: 'Tipo de execução inválido' })
  kind: 'quote' | 'create';

  @IsArray()
  @ArrayMinSize(1, { message: 'Escolha ao menos um ambiente' })
  @IsIn(ENVIRONMENTS, { each: true, message: 'Ambiente inválido' })
  environments: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  profiles?: string[];

  // Cliente real para simular (id da Mais Envios). Só vale para cotação.
  @IsOptional()
  @IsString()
  @MaxLength(64)
  customerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  // Depois de conferir, inativa a pré-postagem criada no portal (padrão: sim).
  @IsOptional()
  @IsBoolean()
  deactivate?: boolean;
}

export class ManualCheckDto {
  @IsIn(ENVIRONMENTS, { message: 'Ambiente inválido' })
  environment: string;

  @IsString()
  @MaxLength(200)
  scenarioKey: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Length(5, 40, { message: 'Informe a etiqueta da pré-postagem' })
  tag: string;
}

export class CustomerSearchDto {
  @IsIn(ENVIRONMENTS, { message: 'Ambiente inválido' })
  environment: string;

  @IsString()
  @Length(3, 60, { message: 'Digite ao menos 3 letras ou números' })
  term: string;
}

export class ListRunsDto {
  @IsOptional()
  @IsIn(['quote', 'create', 'manual'])
  kind?: string;
}

export class ReferencesDto {
  @IsIn(ENVIRONMENTS, { message: 'Ambiente inválido' })
  environment: string;
}
