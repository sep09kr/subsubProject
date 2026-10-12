import { CreateGroupDto } from './create-group.dto';

/** แก้กลุ่มใช้ฟอร์มเดียวกับตอนสร้าง (frontend ส่ง CreateGroupInput ครบทุกช่อง) */
export class UpdateGroupDto extends CreateGroupDto {}
