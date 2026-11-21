import { Module } from "@nestjs/common";
import { SharesController } from "./shares.controller";
import { SharePublicController } from "./share-public.controller";
import { SharesService } from "./shares.service";

@Module({
  controllers: [SharesController, SharePublicController],
  providers: [SharesService],
})
export class SharesModule {}
