import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { AttachmentService } from "../../core/attachment/AttachmentService";
import type { AttachmentView } from "../../core/attachment/types";

interface UploadAttachmentBody {
  filename?: string;
  name?: string;
  contentType?: string;
  mime?: string;
  data?: string;
}

interface HeaderWriter {
  setHeader(name: string, value: string | number): void;
}

@Controller("attachments")
export class AttachmentController {
  constructor(
    private readonly context: DecafRequestContext,
    @Service("harness-attachments")
    private readonly attachments: AttachmentService
  ) {}

  @Post()
  upload(
    @Body() body: UploadAttachmentBody = {}
  ): Promise<AttachmentView> {
    return this.attachments.upload(
      {
        filename: (body.filename ?? body.name) as string,
        contentType: body.contentType ?? body.mime,
        data: body.data as string,
      },
      this.context
    );
  }

  @Get()
  list(): Promise<AttachmentView[]> {
    return this.attachments.list(this.context);
  }

  @Get(":id")
  get(@Param("id") id: string): Promise<AttachmentView> {
    return this.attachments.get(id, this.context);
  }

  @Get(":id/content")
  async content(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: HeaderWriter
  ): Promise<StreamableFile> {
    const { attachment, data } = await this.attachments.content(
      id,
      this.context
    );
    response.setHeader("Content-Type", attachment.contentType);
    response.setHeader("Content-Length", data.length);
    response.setHeader(
      "Content-Disposition",
      `inline; filename="${attachment.filename.replace(/"/g, "")}"`
    );
    return new StreamableFile(data);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@Param("id") id: string): Promise<void> {
    await this.attachments.delete(id, this.context);
  }
}
